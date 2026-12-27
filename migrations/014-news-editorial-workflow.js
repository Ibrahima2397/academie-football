function run(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, (error) => error ? reject(error) : resolve());
    });
}

function all(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (error, rows) => error ? reject(error) : resolve(rows));
    });
}

module.exports = {
    version: 14,
    name: 'news-editorial-workflow',
    async up(db) {
        const columns = await all(db, 'PRAGMA table_info(news_articles)');
        if (!columns.some((col) => col.name === 'status')) {
            await run(db, "ALTER TABLE news_articles ADD COLUMN status TEXT NOT NULL DEFAULT 'publie'");
            await run(db, "UPDATE news_articles SET status = CASE WHEN is_published = 1 THEN 'publie' ELSE 'brouillon' END");
        }
        if (!columns.some((col) => col.name === 'is_featured')) {
            await run(db, 'ALTER TABLE news_articles ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0');
        }
        if (!columns.some((col) => col.name === 'author_name')) {
            await run(db, "ALTER TABLE news_articles ADD COLUMN author_name TEXT NOT NULL DEFAULT 'Rédaction Académie FADY'");
        }
        if (!columns.some((col) => col.name === 'archived_at')) {
            await run(db, 'ALTER TABLE news_articles ADD COLUMN archived_at DATETIME');
        }
        await run(db, 'CREATE INDEX IF NOT EXISTS idx_news_status ON news_articles (status, published_at DESC)');
    }
};
