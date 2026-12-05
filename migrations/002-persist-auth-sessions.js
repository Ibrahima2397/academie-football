module.exports = {
    version: 2,
    name: 'persist-auth-sessions',
    async up(db) {
        await new Promise((resolve, reject) => {
            db.run(`CREATE TABLE IF NOT EXISTS auth_sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL,
                expires_at INTEGER NOT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )`, (error) => error ? reject(error) : resolve());
        });
        await new Promise((resolve, reject) => {
            db.run('CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id)', (error) =>
                error ? reject(error) : resolve());
        });
        await new Promise((resolve, reject) => {
            db.run('CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at ON auth_sessions(expires_at)', (error) =>
                error ? reject(error) : resolve());
        });
    }
};
