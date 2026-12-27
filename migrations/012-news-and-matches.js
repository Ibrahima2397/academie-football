function run(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, (error) => error ? reject(error) : resolve());
    });
}

module.exports = {
    version: 12,
    name: 'news-and-matches',
    async up(db) {
        await run(db, `CREATE TABLE IF NOT EXISTS news_articles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'Club'
                CHECK(category IN ('Club', 'Matchs', 'Formation', 'Détection', 'Événement')),
            summary TEXT NOT NULL,
            content TEXT NOT NULL,
            image_url TEXT NOT NULL DEFAULT '',
            published_at DATE NOT NULL,
            is_published INTEGER NOT NULL DEFAULT 1 CHECK(is_published IN (0, 1)),
            created_by INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (created_by) REFERENCES users (id)
        )`);

        await run(db, `CREATE TABLE IF NOT EXISTS match_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            team_name TEXT NOT NULL,
            opponent TEXT NOT NULL,
            competition TEXT NOT NULL DEFAULT 'Match amical',
            match_date TEXT NOT NULL,
            location TEXT NOT NULL,
            score_home INTEGER,
            score_away INTEGER,
            status TEXT NOT NULL DEFAULT 'programme'
                CHECK(status IN ('programme', 'termine', 'reporte')),
            notes TEXT NOT NULL DEFAULT '',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        await run(db, 'CREATE INDEX IF NOT EXISTS idx_news_published ON news_articles (is_published, published_at DESC)');
        await run(db, 'CREATE INDEX IF NOT EXISTS idx_matches_date ON match_events (match_date ASC)');
    }
};
