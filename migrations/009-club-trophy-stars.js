function run(db, sql, parameters = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, parameters, (error) => error ? reject(error) : resolve());
    });
}

module.exports = {
    version: 9,
    name: 'club-trophy-stars',
    async up(db) {
        await run(db, `CREATE TABLE IF NOT EXISTS club_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        await run(
            db,
            "INSERT OR IGNORE INTO club_settings (key, value) VALUES ('trophy_stars', '2')"
        );
    }
};
