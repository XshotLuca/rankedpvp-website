const mysql = require("mysql2/promise");

const db = mysql.createPool({
    host: 'toni.n.u0.eu',
    port: 11111,
    user: 'u5741_MIB71SzIW0',
    password: 'DRQwpnm=oQ4vRTTC@7yEBN!v',
    database: 's5741_web2',
    waitForConnections: true,
    connectionLimit: 3
});

module.exports = async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
        return res.status(200).end();
    }

    try {
        const data = req.method === "POST" ? req.body : req.query;
        const { name, wins, losses, streak, best_streak, mace_ptk, sword_ptk, crystal_ptk, uhc_ptk } = data;

        if (!name) {
            return res.status(400).json({ success: false, error: "Kein Name angegeben" });
        }

        const p = {
            name,
            wins: parseInt(wins) || 0,
            losses: parseInt(losses) || 0,
            streak: parseInt(streak) || 0,
            best_streak: parseInt(best_streak) || 0,
            mace_ptk: parseInt(mace_ptk) || 0,
            sword_ptk: parseInt(sword_ptk) || 0,
            crystal_ptk: parseInt(crystal_ptk) || 0,
            uhc_ptk: parseInt(uhc_ptk) || 0
        };
        p.total_ptk = p.mace_ptk + p.sword_ptk + p.crystal_ptk + p.uhc_ptk;

        const dbSafeName = p.name.substring(0, 16);
        const query = `INSERT INTO stats_table (name, wins, losses, streak, best_streak, mace_ptk, sword_ptk, crystal_ptk, uhc_ptk, total_ptk) 
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) 
                       ON DUPLICATE KEY UPDATE wins=VALUES(wins), losses=VALUES(losses), streak=VALUES(streak), best_streak=VALUES(best_streak), mace_ptk=VALUES(mace_ptk), sword_ptk=VALUES(sword_ptk), crystal_ptk=VALUES(crystal_ptk), uhc_ptk=VALUES(uhc_ptk), total_ptk=VALUES(total_ptk);`;
        
        await db.query(query, [dbSafeName, p.wins, p.losses, p.streak, p.best_streak, p.mace_ptk, p.sword_ptk, p.crystal_ptk, p.uhc_ptk, p.total_ptk]);

        return res.status(200).json({ success: true });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
};