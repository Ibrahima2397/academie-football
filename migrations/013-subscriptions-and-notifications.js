function run(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, (error) => error ? reject(error) : resolve());
    });
}

module.exports = {
    version: 13,
    name: 'subscriptions-and-notifications',
    async up(db) {
        await run(db, `CREATE TABLE IF NOT EXISTS newsletter_subscribers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE NOT NULL,
            fullname TEXT NOT NULL DEFAULT '',
            topics TEXT NOT NULL DEFAULT '["club","matchs","detections","boutique"]',
            status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'unsubscribed')),
            consent_given INTEGER NOT NULL DEFAULT 1 CHECK(consent_given IN (0, 1)),
            consent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            unsubscribe_token TEXT UNIQUE NOT NULL,
            unsubscribed_at DATETIME,
            source_page TEXT NOT NULL DEFAULT 'site',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        await run(db, `CREATE TABLE IF NOT EXISTS club_notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            topic TEXT NOT NULL DEFAULT 'club'
                CHECK(topic IN ('all', 'club', 'matchs', 'detections', 'boutique')),
            link_url TEXT NOT NULL DEFAULT '',
            recipient_count INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
            created_by INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (created_by) REFERENCES users (id)
        )`);

        await run(db, 'CREATE INDEX IF NOT EXISTS idx_subscribers_status ON newsletter_subscribers (status)');
        await run(db, 'CREATE INDEX IF NOT EXISTS idx_notifications_created ON club_notifications (is_active, created_at DESC)');
    }
};
