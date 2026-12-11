module.exports = {
    version: 6,
    name: 'rename-seniors-category',
    async up(db) {
        const statements = [
            `UPDATE categories
             SET name = replace(name, 'Seniors D1', 'U13-U15'),
                 description = 'Équipe de formation des jeunes U13 à U15'
             WHERE id = 2 AND (name LIKE '%Seniors D1%' OR description LIKE '%Division 1%')`,
            `UPDATE teams
             SET name = replace(name, 'Seniors D1', 'U13-U15')
             WHERE name LIKE '%Seniors D1%'`
        ];

        for (const statement of statements) {
            await new Promise((resolve, reject) => {
                db.run(statement, (error) => error ? reject(error) : resolve());
            });
        }
    }
};
