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

function getRankInfo(pts) {
    const r_p = [0, 50, 150, 300, 500, 800, 1200, 1750, 2450, 3350, 4500, 6000, 8000, 10500, 13750, 17500, 22000, 27000, 32000];
    const r_n = ["Unranked", "Iron I", "Iron II", "Iron III", "Gold I", "Gold II", "Gold III", "Diamond I", "Diamond II", "Diamond III", "Emerald I", "Emerald II", "Emerald III", "Master I", "Master II", "Master III", "Elite", "Legend", "PRO"];
    let currentRank = "Unranked";
    for (let i = 0; i < r_p.length; i++) {
        if (pts >= r_p[i]) currentRank = r_n[i];
    }
    return { currentRank };
}

module.exports = async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    
    if (req.method === "OPTIONS") {
        return res.status(200).end();
    }

    try {
        const category = req.query.category || "all";
        let sortKey = "total_ptk";
        if (category !== "all" && category.trim() !== "") {
            sortKey = `${category.toLowerCase().trim()}_ptk`;
        }

        const [rows] = await db.query("SELECT * FROM stats_table");
        let sortedList = [...rows].sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0));
        let top100 = sortedList.slice(0, 100);

        const mapped = top100.map(p => {
            const pts = p[sortKey] !== undefined ? p[sortKey] : 0;
            return {
                name: p.name,
                wins: p.wins || 0,
                losses: p.losses || 0,
                streak: p.streak || 0,
                best_streak: p.best_streak || 0,
                mace_ptk: p.mace_ptk || 0,
                sword_ptk: p.sword_ptk || 0,
                crystal_ptk: p.crystal_ptk || 0,
                uhc_ptk: p.uhc_ptk || 0,
                total_ptk: p.total_ptk || 0,
                displayed_ptk: pts,
                rank: getRankInfo(pts).currentRank
            };
        });

        return res.status(200).json(mapped);
    } catch (err) {
        return res.status(500).json({ error: err.message });
    }
};