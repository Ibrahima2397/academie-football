const fs = require('node:fs/promises');
const path = require('node:path');
const sqlite3 = require('sqlite3').verbose();
const { randomUUID } = require('node:crypto');

function backupTimestamp(date) {
    return date.toISOString().replace(/[:.]/g, '-');
}

function runBackup(db, destination) {
    return new Promise((resolve, reject) => {
        const backup = db.backup(destination);
        const finish = () => {
            backup.finish((finishError) => {
                if (finishError) return reject(finishError);
                resolve();
            });
        };
        const step = () => {
            backup.step(-1, (error, completed) => {
                if (error) return reject(error);
                if (completed) return finish();
                setImmediate(step);
            });
        };
        step();
    });
}

function verifyBackup(filename) {
    return new Promise((resolve, reject) => {
        const backupDb = new sqlite3.Database(filename, sqlite3.OPEN_READONLY, (openError) => {
            if (openError) return reject(openError);
            backupDb.get('PRAGMA integrity_check', (checkError, row) => {
                backupDb.close((closeError) => {
                    if (checkError) return reject(checkError);
                    if (closeError) return reject(closeError);
                    if (row.integrity_check !== 'ok') {
                        return reject(new Error(`La vérification de sauvegarde a échoué : ${row.integrity_check}`));
                    }
                    resolve();
                });
            });
        });
    });
}

async function createBackup(db, directory, now = new Date()) {
    await fs.mkdir(directory, { recursive: true });

    const filename = `academie-${backupTimestamp(now)}.sqlite`;
    const destination = path.join(directory, filename);
    const temporaryFile = `${destination}.${randomUUID()}.tmp`;

    try {
        await runBackup(db, temporaryFile);
        await verifyBackup(temporaryFile);
        await fs.rename(temporaryFile, destination);
        return destination;
    } catch (error) {
        await fs.rm(temporaryFile, { force: true }).catch((cleanupError) => {
            error.cleanupError = cleanupError;
        });
        throw error;
    }
}

async function pruneBackups(directory, retentionDays, now = Date.now()) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    const expiration = now - retentionDays * 24 * 60 * 60 * 1000;

    await Promise.all(entries
        .filter((entry) => entry.isFile() && /^academie-\d{4}-\d{2}-\d{2}T[\d-]+Z\.sqlite$/.test(entry.name))
        .map(async (entry) => {
            const filename = path.join(directory, entry.name);
            const details = await fs.stat(filename);
            if (details.mtimeMs < expiration) await fs.unlink(filename);
        }));
}

async function startBackupScheduler({ db, directory, intervalHours = 24, retentionDays = 30, onError = console.error }) {
    if (!Number.isSafeInteger(intervalHours) || intervalHours < 1) {
        throw new Error('ACADEMIE_BACKUP_INTERVAL_HOURS doit être un entier supérieur ou égal à 1.');
    }
    if (!Number.isSafeInteger(retentionDays) || retentionDays < 1) {
        throw new Error('ACADEMIE_BACKUP_RETENTION_DAYS doit être un entier supérieur ou égal à 1.');
    }

    const makeBackup = async () => {
        const filename = await createBackup(db, directory);
        await pruneBackups(directory, retentionDays);
        console.info(`Sauvegarde SQLite créée : ${filename}`);
    };

    await makeBackup();

    let activeBackup;
    const createScheduledBackup = () => {
        if (activeBackup) return activeBackup;
        activeBackup = (async () => {
            try {
                await makeBackup();
            } catch (error) {
                onError('Échec de la sauvegarde automatique SQLite:', error);
            } finally {
                activeBackup = undefined;
            }
        })();
        return activeBackup;
    };

    const timer = setInterval(createScheduledBackup, intervalHours * 60 * 60 * 1000);
    timer.unref();

    return async () => {
        clearInterval(timer);
        if (activeBackup) await activeBackup;
    };
}

module.exports = { createBackup, pruneBackups, startBackupScheduler };
