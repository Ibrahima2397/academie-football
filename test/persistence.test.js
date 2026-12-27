const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sqlite3 = require('sqlite3').verbose();
const test = require('node:test');
const { runMigrations } = require('../migrations');
const { createBackup, pruneBackups } = require('../lib/backups');

function openDatabase(filename) {
    return new Promise((resolve, reject) => {
        const db = new sqlite3.Database(filename, (error) => error ? reject(error) : resolve(db));
    });
}

function run(db, sql, parameters = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, parameters, function(error) {
            if (error) return reject(error);
            resolve(this);
        });
    });
}

function get(db, sql, parameters = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, parameters, (error, row) => error ? reject(error) : resolve(row));
    });
}

function close(db) {
    return new Promise((resolve, reject) => {
        db.close((error) => error ? reject(error) : resolve());
    });
}

test('applique une migration versionnée sur une base historique sans perdre les données', async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'academie-migration-test-'));
    const db = await openDatabase(path.join(directory, 'legacy.sqlite'));
    t.after(async () => {
        await close(db);
        await fs.rm(directory, { recursive: true, force: true });
    });

    await run(db, 'CREATE TABLE users (id INTEGER PRIMARY KEY, fullname TEXT, email TEXT)');
    await run(db, 'CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT, description TEXT, price_per_month REAL)');
    await run(db, 'CREATE TABLE players (id INTEGER PRIMARY KEY, firstname TEXT, lastname TEXT)');
    await run(db, 'CREATE TABLE gallery_media (id INTEGER PRIMARY KEY, file_name TEXT)');
    await run(db, 'CREATE TABLE teams (id INTEGER PRIMARY KEY, name TEXT)');
    await run(db, 'CREATE TABLE trainings (id INTEGER PRIMARY KEY, day_of_week TEXT, start_time TEXT, end_time TEXT, location TEXT)');
    await run(db, 'CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price_gnf INTEGER)');
    await run(db, 'INSERT INTO categories VALUES (1, ?, ?, 50)', ['Enfants (U8-U12)', 'Ancienne catégorie']);
    await run(db, 'INSERT INTO categories VALUES (2, ?, ?, 75)', ['Seniors D1', 'Équipe senior engagée en Division 1']);
    await run(db, 'INSERT INTO categories VALUES (3, ?, ?, 120)', ['U15 Régional', 'Équipe U15 engagée au niveau régional']);
    await run(db, 'INSERT INTO players VALUES (1, ?, ?)', ['Awa', 'Diallo']);
    await run(db, 'INSERT INTO gallery_media VALUES (1, ?)', ['legacy.jpg']);
    await run(db, 'INSERT INTO teams VALUES (1, ?)', ['U10 Elite']);
    await run(db, 'INSERT INTO teams VALUES (2, ?)', ['Seniors D1']);
    await run(db, 'INSERT INTO teams VALUES (3, ?)', ['U15 Régional']);
    await run(db, 'INSERT INTO trainings VALUES (1, ?, ?, ?, ?)', [
        'Lundi', '17h00', '18h00', 'Terrain Sud'
    ]);

    await runMigrations(db);
    await runMigrations(db);

    const playerColumns = await new Promise((resolve, reject) => {
        db.all('PRAGMA table_info(players)', (error, rows) => error ? reject(error) : resolve(rows));
    });
    const galleryColumns = await new Promise((resolve, reject) => {
        db.all('PRAGMA table_info(gallery_media)', (error, rows) => error ? reject(error) : resolve(rows));
    });
    const teamColumns = await new Promise((resolve, reject) => {
        db.all('PRAGMA table_info(teams)', (error, rows) => error ? reject(error) : resolve(rows));
    });

    assert.ok(playerColumns.some((column) => column.name === 'team_id'));
    assert.ok(galleryColumns.some((column) => column.name === 'is_approved'));
    assert.ok(teamColumns.some((column) => column.name === 'coach_photo_url'));
    assert.equal((await get(db, 'SELECT firstname FROM players WHERE id = 1')).firstname, 'Awa');
    assert.equal((await get(db, 'SELECT is_approved FROM gallery_media WHERE id = 1')).is_approved, 0);
    const category = await get(db, 'SELECT name, description, price_per_month, currency FROM categories WHERE id = 1');
    assert.equal(category.name, 'U10-U12');
    assert.equal(category.description, 'Équipe de formation des jeunes U10 à U12');
    assert.equal(category.price_per_month, 50);
    assert.equal(category.currency, 'GNF');
    assert.equal((await get(db, 'SELECT name FROM teams WHERE id = 1')).name, 'U10-U12');
    const youthCategory = await get(db, 'SELECT name, description, price_per_month FROM categories WHERE id = 2');
    assert.equal(youthCategory.name, 'U13-U15');
    assert.equal(youthCategory.description, 'Équipe de formation des jeunes U13 à U15');
    assert.equal(youthCategory.price_per_month, 75);
    assert.equal((await get(db, 'SELECT name FROM teams WHERE id = 2')).name, 'U13-U15');
    const veteransCategory = await get(db, 'SELECT name, description, price_per_month FROM categories WHERE id = 3');
    assert.equal(veteransCategory.name, 'Les Vétérans de Fady');
    assert.equal(veteransCategory.description, 'Équipe des vétérans de l’Académie FADY Football');
    assert.equal(veteransCategory.price_per_month, 120);
    assert.equal((await get(db, 'SELECT name FROM teams WHERE id = 3')).name, 'Les Vétérans de Fady');
    assert.equal((await get(db, 'SELECT start_time, location FROM trainings WHERE id = 1')).start_time, '10h00');
    assert.equal((await get(db, "SELECT value FROM club_settings WHERE key = 'trophy_stars'")).value, '2');
    const productColumns = await new Promise((resolve, reject) => {
        db.all('PRAGMA table_info(products)', (error, rows) => error ? reject(error) : resolve(rows));
    });
    assert.ok(productColumns.some((column) => column.name === 'stock_quantity'));
    assert.ok(await get(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'shop_orders'"));
    assert.ok(await get(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'news_articles'"));
    assert.ok(await get(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'match_events'"));
    assert.ok(await get(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'newsletter_subscribers'"));
    assert.ok(await get(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'club_notifications'"));
    const newsColumns = await new Promise((resolve, reject) => {
        db.all('PRAGMA table_info(news_articles)', (error, rows) => error ? reject(error) : resolve(rows));
    });
    assert.ok(newsColumns.some((col) => col.name === 'status'));
    assert.ok(newsColumns.some((col) => col.name === 'is_featured'));
    assert.equal((await get(db, 'SELECT COUNT(*) AS count FROM schema_migrations')).count, 14);
});

test('crée une sauvegarde SQLite intégrité-vérifiée et applique la rétention', async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'academie-backup-test-'));
    const source = await openDatabase(path.join(directory, 'source.sqlite'));
    t.after(async () => {
        await close(source);
        await fs.rm(directory, { recursive: true, force: true });
    });
    await run(source, 'CREATE TABLE sample (value TEXT NOT NULL)');
    await run(source, 'INSERT INTO sample (value) VALUES (?)', ['donnée conservée']);

    const backupDirectory = path.join(directory, 'backups');
    const backupFile = await createBackup(source, backupDirectory, new Date('2026-01-02T03:04:05.000Z'));
    const backup = await openDatabase(backupFile);
    assert.equal((await get(backup, 'SELECT value FROM sample')).value, 'donnée conservée');
    await close(backup);

    const expiredBackup = path.join(backupDirectory, 'academie-2020-01-01T00-00-00-000Z.sqlite');
    await fs.writeFile(expiredBackup, 'expired');
    const oldDate = new Date('2020-01-01T00:00:00.000Z');
    await fs.utimes(expiredBackup, oldDate, oldDate);
    await pruneBackups(backupDirectory, 30, new Date('2026-01-02T03:04:05.000Z').getTime());

    await assert.rejects(fs.access(expiredBackup));
    await fs.access(backupFile);
});
