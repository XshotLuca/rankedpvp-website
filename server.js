const express = require("express");
const cors = require("cors");
const mysql = require("mysql2");
const SFTPClient = require("ssh2-sftp-client");
const fs = require("fs");
const axios = require("axios");

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("."));

let memoryLeaderboard = [];
let uuidToNameCache = {}; 

// --- 1. DATENBANK VERBINDUNG ---
const db = mysql.createPool({
    host: 'toni.n.u0.eu',
    port: 11111,
    user: 'u5741_MIB71SzIW0',
    password: 'DRQwpnm=oQ4vRTTC@7yEBN!v',
    database: 's5741_web2',
    waitForConnections: true,
    connectionLimit: 10
});

db.getConnection((err, connection) => {
    if (err) {
        console.error("❌ MySQL Verbindungsfehler beim Start:", err.message);
    } else {
        console.log("✅ Erfolgreich mit MySQL-Pool verbunden!");
        connection.release();
    }
});

// --- 2. SFTP KONFIGURATION ---
const sftpConfig = {
    host: 'toni.n.u0.eu',
    port: 2022,
    username: '0pe1unguu3n0kv7e.6b156fc5',
    password: '2Cc6e7aC06c05E52d4a3e7e45772c190',
    readyTimeout: 20000
};

// Rechnet Hex in Zahlen um und verhindert MySQL INT-Überläufe (Max: 2.147.483.647)
function parseHexValue(valStr) {
    if (!valStr) return 0;
    const clean = valStr.trim().replace(/^0+/, '');
    if (clean === '') return 0;
    let num = parseInt(clean, 16) || 0;
    
    // Schutz vor kaputten/riesigen Skript-Werten (MySQL Int-Limit)
    if (num > 2000000000) return 2000000000; 
    return num;
}

function cleanPlayerName(nameOrUuid) {
    if (!nameOrUuid) return "";
    return nameOrUuid.replace(/[\"\'\[\]]/g, "").trim();
}

async function fetchRealPlayerName(uuid) {
    if (uuidToNameCache[uuid]) return uuidToNameCache[uuid];
    if (!uuid.includes("-") && uuid.length < 20) return uuid;

    try {
        const cleanUuid = uuid.replace(/-/g, ""); 
        const response = await axios.get(`https://sessionserver.mojang.com/session/minecraft/profile/${cleanUuid}`, { timeout: 3000 });
        if (response.data && response.data.name) {
            console.log(`💡 UUID ${uuid} -> ${response.data.name}`);
            uuidToNameCache[uuid] = response.data.name;
            return response.data.name;
        }
    } catch (e) {
        // Fallback bei Mojang API-Drosselung
    }
    return "Player_" + uuid.substring(0, 8);
}

async function syncVariablesFromMinecraft() {
    const sftp = new SFTPClient();
    try {
        console.log("🔄 Starte SFTP-Download...");
        await sftp.connect(sftpConfig);
        await sftp.fastGet("/plugins/Skript/variables.csv", "./variables.csv");
        await sftp.end();
        console.log("✅ Download abgeschlossen.");
        await parseAndSaveVariables("./variables.csv");
    } catch (err) {
        console.error("⚠️ SFTP Fehler (nutze lokale Datei):", err.message);
        if (fs.existsSync("./variables.csv")) {
            await parseAndSaveVariables("./variables.csv");
        }
    }
}

async function parseAndSaveVariables(filePath) {
    if (!fs.existsSync(filePath)) return;
    
    try {
        const content = fs.readFileSync(filePath, "utf-8");
        const lines = content.split(/\r?\n/);
        let playerStats = {};

        for (let line of lines) {
            if (!line.trim() || line.startsWith('#')) continue;
            
            const parts = line.split(",");
            if (parts.length < 3) continue; 
            
            const originalVarName = parts[0].trim();
            const varNameLower = originalVarName.toLowerCase();
            const hexValue = parts[2].trim(); 
            let realValue = parseHexValue(hexValue);

            // Dynamische Erkennung deiner Skript-Variablen (Beispiel: stats::UUID::wins oder rankpoints::mace::UUID)
            if (varNameLower.includes("stats::") || varNameLower.includes("rankpoints::") || varNameLower.includes("all_points::")) {
                const varParts = originalVarName.split("::");
                let rawId = "";
                let statType = "";

                if (varNameLower.startsWith("all_points::")) {
                    rawId = originalVarName.replace("all_points::", "");
                    statType = "total";
                } else if (varParts.length >= 3) {
                    if (varNameLower.startsWith("rankpoints::")) {
                        statType = varParts[1].toLowerCase(); // z.B. mace, sword
                        rawId = varParts[2];
                    } else {
                        rawId = varParts[1];
                        statType = varParts[2].toLowerCase(); // z.B. wins, losses, streak
                    }
                }

                let pIdentifier = cleanPlayerName(rawId);
                if (pIdentifier === "<none>" || !pIdentifier || pIdentifier.toLowerCase() === "all") continue;

                if (!playerStats[pIdentifier]) {
                    playerStats[pIdentifier] = { 
                        name: pIdentifier, wins: 0, losses: 0, streak: 0, best_streak: 0, 
                        mace_ptk: 0, sword_ptk: 0, crystal_ptk: 0, uhc_ptk: 0, total_ptk: 0 
                    };
                }

                // Werte sauber zuordnen anstatt zu schätzen
                if (statType === "wins") playerStats[pIdentifier].wins = realValue;
                if (statType === "losses") playerStats[pIdentifier].losses = realValue;
                if (statType === "streak") playerStats[pIdentifier].streak = realValue;
                if (statType === "best_streak") playerStats[pIdentifier].best_streak = realValue;
                
                if (statType === "mace") playerStats[pIdentifier].mace_ptk = realValue;
                if (statType === "sword") playerStats[pIdentifier].sword_ptk = realValue;
                if (statType === "crystal") playerStats[pIdentifier].crystal_ptk = realValue;
                if (statType === "uhc") playerStats[pIdentifier].uhc_ptk = realValue;
                
                if (statType === "total") playerStats[pIdentifier].total_ptk = realValue;
            }
        }

        let list = [];
        for (let id in playerStats) {
            const p = playerStats[id];
            
            // Falls total_ptk nicht extra gesetzt wurde, berechnen wir es aus den Einzelkits
            if (p.total_ptk === 0) {
                p.total_ptk = p.mace_ptk + p.sword_ptk + p.crystal_ptk + p.uhc_ptk;
            }
            
            p.name = await fetchRealPlayerName(p.name);
            list.push(p);

            const dbSafeName = p.name.substring(0, 16);
            const query = `INSERT INTO stats_table (name, wins, losses, streak, best_streak, mace_ptk, sword_ptk, crystal_ptk, uhc_ptk, total_ptk) 
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) 
                       ON DUPLICATE KEY UPDATE wins=VALUES(wins), losses=VALUES(losses), streak=VALUES(streak), best_streak=VALUES(best_streak), mace_ptk=VALUES(mace_ptk), sword_ptk=VALUES(sword_ptk), crystal_ptk=VALUES(crystal_ptk), uhc_ptk=VALUES(uhc_ptk), total_ptk=VALUES(total_ptk);`;
            
            db.query(query, [dbSafeName, p.wins, p.losses, p.streak, p.best_streak, p.mace_ptk, p.sword_ptk, p.crystal_ptk, p.uhc_ptk, p.total_ptk], (err) => {
                if (err) console.error("❌ SQL Insert Fehler für Spieler " + dbSafeName, err.message);
            });
        }

        memoryLeaderboard = list;
        console.log(`💾 Daten geladen: ${list.length} Spieler erfolgreich verarbeitet.`);
    } catch (e) {
        console.error("❌ Fehler beim Parsen der Datei:", e.message);
    }
}

setInterval(syncVariablesFromMinecraft, 15000);

function getRankInfo(pts) {
    const r_p = [0, 50, 150, 300, 500, 800, 1200, 1750, 2450, 3350, 4500, 6000, 8000, 10500, 13750, 17500, 22000, 27000, 32000];
    const r_n = ["Unranked", "Iron I", "Iron II", "Iron III", "Gold I", "Gold II", "Gold III", "Diamond I", "Diamond II", "Diamond III", "Emerald I", "Emerald II", "Emerald III", "Master I", "Master II", "Master III", "Elite", "Legend", "PRO"];
    let currentRank = "Unranked";
    for (let i = 0; i < r_p.length; i++) {
        if (pts >= r_p[i]) currentRank = r_n[i];
    }
    return { currentRank };
}

app.get("/api/leaderboard", (req, res) => {
    const category = req.query.category || "all";
    let sortKey = "total_ptk";
    if (category !== "all" && category.trim() !== "") {
        sortKey = `${category.toLowerCase().trim()}_ptk`;
    }

    let sortedList = [...memoryLeaderboard].sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0));
    let top100 = sortedList.slice(0, 100);

    const mapped = top100.map(p => {
        const pts = p[sortKey] !== undefined ? p[sortKey] : 0;
        return {
            name: p.name, wins: p.wins || 0, losses: p.losses || 0, streak: p.streak || 0, best_streak: p.best_streak || 0,
            mace_ptk: p.mace_ptk || 0, sword_ptk: p.sword_ptk || 0, crystal_ptk: p.crystal_ptk || 0, uhc_ptk: p.uhc_ptk || 0,
            total_ptk: p.total_ptk || 0, displayed_ptk: pts, rank: getRankInfo(pts).currentRank
        };
    });
    res.json(mapped);
});

app.get("/favicon.ico", (req, res) => res.status(204).end());

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`Server läuft auf Port ${PORT}`);
});