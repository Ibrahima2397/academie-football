function run(db, sql) {
    return new Promise((resolve, reject) => {
        db.run(sql, (error) => error ? reject(error) : resolve());
    });
}

module.exports = {
    version: 8,
    name: 'team-coach-photos-and-u10-category',
    async up(db) {
        const columns = await new Promise((resolve, reject) => {
            db.all('PRAGMA table_info(teams)', (error, rows) => error ? reject(error) : resolve(rows));
        });
        if (!columns.some((column) => column.name === 'coach_photo_url')) {
            await run(db, 'ALTER TABLE teams ADD COLUMN coach_photo_url TEXT');
        }

        await run(db, `UPDATE categories
                       SET name = 'U10-U12',
                           description = 'Équipe de formation des jeunes U10 à U12'
                       WHERE id = 1 AND name LIKE 'U10-U12%Régional%'`);
        await run(db, `UPDATE teams
                       SET name = 'U10-U12'
                       WHERE name LIKE 'U10-U12%Régional%'`);
    }
};
