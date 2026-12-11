module.exports = {
    version: 7,
    name: 'rename-u15-category',
    async up(db) {
        await new Promise((resolve, reject) => {
            db.run(`UPDATE categories
                    SET name = 'Les Vétérans de Fady',
                        description = 'Équipe des vétérans de l’Académie FADY Football'
                    WHERE id = 3 AND (
                        name LIKE '%U15%' OR
                        description LIKE '%U15%'
                    )`, (error) => error ? reject(error) : resolve());
        });

        await new Promise((resolve, reject) => {
            db.run(`UPDATE teams
                    SET name = 'Les Vétérans de Fady'
                    WHERE name LIKE '%U15 Régional%' OR name = 'U15'`,
            (error) => error ? reject(error) : resolve());
        });
    }
};
