module.exports = {
    version: 5,
    name: 'rename-u17-category',
    async up(db) {
        const statements = [
            `UPDATE categories
             SET name = replace(name, 'U17', 'U10-U12'),
                 description = replace(description, 'U17', 'U10-U12')
             WHERE name LIKE '%U17%' OR description LIKE '%U17%'`,
            `UPDATE teams
             SET name = replace(name, 'U17', 'U10-U12')
             WHERE name LIKE '%U17%'`
        ];

        for (const statement of statements) {
            await new Promise((resolve, reject) => {
                db.run(statement, (error) => error ? reject(error) : resolve());
            });
        }
    }
};
