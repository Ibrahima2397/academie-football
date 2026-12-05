module.exports = {
    version: 4,
    name: 'membership-payments',
    async up(db) {
        await new Promise((resolve, reject) => {
            db.run(`CREATE TABLE IF NOT EXISTS membership_payments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_id INTEGER NOT NULL,
                period_month TEXT NOT NULL CHECK(period_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
                amount_gnf INTEGER NOT NULL CHECK(amount_gnf >= 0),
                method TEXT NOT NULL CHECK(method IN ('cash', 'mobile_money', 'bank_transfer')),
                reference TEXT,
                status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'paid', 'rejected')),
                receipt_number TEXT UNIQUE,
                review_note TEXT,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                paid_at DATETIME,
                verified_by INTEGER,
                FOREIGN KEY (player_id) REFERENCES players (id) ON DELETE CASCADE,
                FOREIGN KEY (verified_by) REFERENCES users (id)
            )`, (error) => error ? reject(error) : resolve());
        });
        await new Promise((resolve, reject) => {
            db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_membership_payments_active_period
                    ON membership_payments(player_id, period_month)
                    WHERE status IN ('pending', 'paid')`, (error) => error ? reject(error) : resolve());
        });
        await new Promise((resolve, reject) => {
            db.run('CREATE INDEX IF NOT EXISTS idx_membership_payments_status_created ON membership_payments(status, created_at)', (error) =>
                error ? reject(error) : resolve());
        });
    }
};
