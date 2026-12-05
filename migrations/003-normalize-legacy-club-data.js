module.exports = {
    version: 3,
    name: 'normalize-legacy-club-data',
    async up(db) {
        const statements = [
            `UPDATE categories
             SET name = CASE id
                     WHEN 1 THEN 'U17 Régional'
                     WHEN 2 THEN 'Seniors D1'
                     WHEN 3 THEN 'U15 Régional'
                 END,
                 description = CASE id
                     WHEN 1 THEN 'Équipe U17 engagée au niveau régional'
                     WHEN 2 THEN 'Équipe senior engagée en Division 1'
                     WHEN 3 THEN 'Équipe U15 engagée au niveau régional'
                 END
             WHERE name IN ('Enfants (U8-U12)', 'Jeunes (U13-U17)', 'Élite (U18+)')`,
            `UPDATE teams
             SET name = CASE name
                 WHEN 'U10 Elite' THEN 'U17 Régional'
                 WHEN 'U14 Élite' THEN 'Seniors D1'
                 WHEN 'U18 Elite' THEN 'U15 Régional'
             END
             WHERE name IN ('U10 Elite', 'U14 Élite', 'U18 Elite')`,
            `UPDATE trainings SET location = CASE location
                 WHEN 'Terrain Sud' THEN 'Terrain de Fadi'
                 WHEN 'Terrain Nord' THEN 'Terrain de Tata'
                 WHEN 'Terrain Principal' THEN 'Grand Stade Régional de Labé'
                 ELSE location
             END
             WHERE location IN ('Terrain Sud', 'Terrain Nord', 'Terrain Principal')`,
            `UPDATE trainings SET start_time = '10h00', end_time = '12h00'
             WHERE id = 1 AND day_of_week = 'Lundi' AND start_time = '17h00' AND end_time = '18h00'`,
            `UPDATE trainings SET start_time = '16h30', end_time = '18h30'
             WHERE id = 2 AND day_of_week = 'Lundi' AND start_time = '18h30' AND end_time = '19h30'`,
            `UPDATE trainings SET start_time = '19h00', end_time = '20h30'
             WHERE id = 3 AND day_of_week = 'Lundi' AND start_time = '20h00' AND end_time = '21h30'`
        ];

        for (const statement of statements) {
            await new Promise((resolve, reject) => {
                db.run(statement, (error) => error ? reject(error) : resolve());
            });
        }
    }
};
