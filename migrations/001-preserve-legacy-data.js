function run(db, sql, parameters = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, parameters, (error) => error ? reject(error) : resolve());
    });
}

function all(db, sql) {
    return new Promise((resolve, reject) => {
        db.all(sql, (error, rows) => error ? reject(error) : resolve(rows));
    });
}

async function ensureColumn(db, table, column, definition) {
    const columns = await all(db, `PRAGMA table_info("${table}")`);
    if (!columns.some((entry) => entry.name === column)) {
        await run(db, `ALTER TABLE "${table}" ADD COLUMN "${column}" ${definition}`);
    }
}

module.exports = {
    version: 1,
    name: 'preserve-legacy-data',
    async up(db) {
        await ensureColumn(db, 'players', 'team_id', 'INTEGER');
        await ensureColumn(db, 'categories', 'currency', "TEXT NOT NULL DEFAULT 'GNF'");
        await ensureColumn(db, 'gallery_media', 'is_approved', 'INTEGER NOT NULL DEFAULT 0 CHECK(is_approved IN (0, 1))');
        await run(db, "UPDATE categories SET currency = 'GNF' WHERE currency IS NULL OR currency != 'GNF'");
    }
};
