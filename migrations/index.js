const migrations = [
    require('./001-preserve-legacy-data'),
    require('./002-persist-auth-sessions'),
    require('./003-normalize-legacy-club-data'),
    require('./004-membership-payments'),
    require('./005-rename-u17-category'),
    require('./006-rename-seniors-category'),
    require('./007-rename-u15-category'),
    require('./008-team-coach-photos-and-u10-category'),
    require('./009-club-trophy-stars'),
    require('./010-shop-orders-and-stock'),
    require('./011-product-category-visuals'),
    require('./012-news-and-matches'),
    require('./013-subscriptions-and-notifications'),
    require('./014-news-editorial-workflow')
];

function run(db, sql, parameters = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, parameters, (error) => error ? reject(error) : resolve());
    });
}

function all(db, sql, parameters = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, parameters, (error, rows) => error ? reject(error) : resolve(rows));
    });
}

async function runMigrations(db) {
    await run(db, `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);

    const appliedRows = await all(db, 'SELECT version FROM schema_migrations');
    const appliedVersions = new Set(appliedRows.map((row) => row.version));

    for (const migration of migrations) {
        if (appliedVersions.has(migration.version)) continue;

        await run(db, 'BEGIN IMMEDIATE');
        try {
            await migration.up(db);
            await run(db, 'INSERT INTO schema_migrations (version, name) VALUES (?, ?)', [
                migration.version,
                migration.name
            ]);
            await run(db, 'COMMIT');
        } catch (error) {
            await run(db, 'ROLLBACK').catch((rollbackError) => {
                error.rollbackError = rollbackError;
            });
            throw error;
        }
    }

    return migrations.length;
}

module.exports = { runMigrations };
