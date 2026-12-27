const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const bodyParser = require('body-parser');
const crypto = require('crypto');
const fs = require('fs');
const multer = require('multer');
const path = require('path');
const { runMigrations } = require('./migrations');
const { startBackupScheduler } = require('./lib/backups');
const { registerShopOrderRoutes } = require('./lib/shop-orders');
const { registerNewsAndMatchRoutes } = require('./lib/news');
const { registerSubscriptionRoutes } = require('./lib/subscriptions');
const {
    configureSecurity,
    loginLimiter,
    publicWriteLimiter,
    normalizeEmail,
    isValidEmail,
    isValidPassword,
    isSafeText
} = require('./lib/security');

const app = express();
const PORT = process.env.PORT || 3000;
const databasePath = process.env.ACADEMIE_DB_PATH || path.join(__dirname, 'academie.db');
const galleryUploadDirectory = process.env.GALLERY_UPLOAD_DIR || path.join(__dirname, 'uploads', 'gallery');
const directorUploadDirectory = process.env.DIRECTOR_UPLOAD_DIR || path.join(__dirname, 'uploads', 'directors');
const coachUploadDirectory = process.env.COACH_UPLOAD_DIR || path.join(__dirname, 'uploads', 'coaches');
const productUploadDirectory = process.env.PRODUCT_UPLOAD_DIR || path.join(__dirname, 'uploads', 'products');
const newsUploadDirectory = process.env.NEWS_UPLOAD_DIR || path.join(__dirname, 'uploads', 'news');
const catalogSeed = require('./data/catalog-seed.json');
const productCategories = ['equipements-joueur', 'gardien', 'ballons', 'entrainement', 'terrain', 'accessoires'];
const productBadgeStyles = new Set(['', 'bestseller', 'official', 'pro']);
const authSessionLifetime = 12 * 60 * 60 * 1000;
let authenticationBootstrapReady = process.env.NODE_ENV !== 'production';
let galleryApprovalSchemaReady = false;
let resolveDatabaseReady;
let rejectDatabaseReady;
let stopBackupScheduler = async () => {};
const databaseReady = new Promise((resolve, reject) => {
    resolveDatabaseReady = resolve;
    rejectDatabaseReady = reject;
});
databaseReady.catch(() => {});

if (process.env.ADMIN_BOOTSTRAP_PASSWORD && process.env.ADMIN_BOOTSTRAP_PASSWORD.length < 16) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD doit contenir au moins 16 caractères.');
}
if (process.env.NODE_ENV === 'production' && !process.env.ADMIN_BOOTSTRAP_PASSWORD) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD est obligatoire en production.');
}

fs.mkdirSync(galleryUploadDirectory, { recursive: true });
fs.mkdirSync(directorUploadDirectory, { recursive: true });
fs.mkdirSync(coachUploadDirectory, { recursive: true });
fs.mkdirSync(productUploadDirectory, { recursive: true });
fs.mkdirSync(newsUploadDirectory, { recursive: true });

// Middleware
configureSecurity(app);

app.use(bodyParser.json({ limit: '100kb' }));
app.use(bodyParser.urlencoded({ extended: false, limit: '100kb' }));
app.use('/css', express.static(path.join(__dirname, 'css'), { index: false }));
app.use('/js', express.static(path.join(__dirname, 'js'), { index: false }));
app.use('/images', express.static(path.join(__dirname, 'images'), { index: false }));
app.use('/html', express.static(path.join(__dirname, 'html'), { index: false }));
app.use('/uploads/directors', express.static(directorUploadDirectory, { index: false }));
app.use('/uploads/coaches', express.static(coachUploadDirectory, { index: false }));
app.use('/uploads/products', express.static(productUploadDirectory, { index: false }));
app.use('/uploads/news', express.static(newsUploadDirectory, { index: false }));
app.get(['/', '/index.html'], (req, res, next) => {
    res.sendFile(path.join(__dirname, 'index.html'), (err) => {
        if (err) next(err);
    });
});

// Connexion à la base de données SQLite
const db = new sqlite3.Database(databasePath, (err) => {
    if (err) {
        console.error('Erreur lors de la connexion à la base de données:', err.message);
        rejectDatabaseReady(err);
    } else {
        console.log('Connecté à la base de données SQLite (academie.db)');
        
        // Initialisation du schéma robuste
        db.serialize(() => {
            // Table des utilisateurs (avec rôles)
            db.run(`CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                fullname TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password TEXT NOT NULL,
                role TEXT DEFAULT 'player', -- admin, coach, player, parent
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`);

            // Catégories des équipes de l'académie
            db.run(`CREATE TABLE IF NOT EXISTS categories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT,
                price_per_month REAL
            )`, () => {
                // Insertion des catégories par défaut
                const stmt = db.prepare("INSERT OR IGNORE INTO categories (id, name, description, price_per_month) VALUES (?, ?, ?, ?)");
                stmt.run(1, 'U10-U12', 'Équipe de formation des jeunes U10 à U12', 50);
                stmt.run(2, 'U13-U15', 'Équipe de formation des jeunes U13 à U15', 75);
                stmt.run(3, 'Les Vétérans de Fady', 'Équipe des vétérans de l’Académie FADY Football', 120);
                stmt.finalize((finalizeError) => {
                    if (finalizeError) console.error('Erreur lors de l’initialisation des catégories:', finalizeError.message);
                });
            });

            // Table des entraîneurs
            db.run(`CREATE TABLE IF NOT EXISTS coaches (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER UNIQUE,
                bio TEXT,
                specialty TEXT,
                experience_years INTEGER,
                FOREIGN KEY (user_id) REFERENCES users (id)
            )`);

            // Table des équipes
            db.run(`CREATE TABLE IF NOT EXISTS teams (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                category_id INTEGER,
                coach_id INTEGER,
                FOREIGN KEY (category_id) REFERENCES categories (id),
                FOREIGN KEY (coach_id) REFERENCES coaches (id)
            )`);

            // Table des joueurs
            db.run(`CREATE TABLE IF NOT EXISTS players (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER UNIQUE,
                firstname TEXT NOT NULL,
                lastname TEXT NOT NULL,
                birth_date DATE,
                position TEXT,
                category_id INTEGER,
                team_id INTEGER,
                FOREIGN KEY (user_id) REFERENCES users (id),
                FOREIGN KEY (category_id) REFERENCES categories (id),
                FOREIGN KEY (team_id) REFERENCES teams (id)
            )`);

            // Table des entraînements
            db.run(`CREATE TABLE IF NOT EXISTS trainings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                team_id INTEGER,
                day_of_week TEXT,
                start_time TEXT,
                end_time TEXT,
                location TEXT,
                FOREIGN KEY (team_id) REFERENCES teams (id)
            )`);

            db.run(`CREATE TABLE IF NOT EXISTS training_day_settings (
                day_of_week TEXT PRIMARY KEY,
                is_active INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0, 1))
            )`);

            db.run(`CREATE TABLE IF NOT EXISTS club_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`, () => {
                db.run("INSERT OR IGNORE INTO club_settings (key, value) VALUES ('trophy_stars', '2')");
            });

            // Table des inscriptions
            db.run(`CREATE TABLE IF NOT EXISTS inscriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_id INTEGER,
                category_id INTEGER,
                status TEXT DEFAULT 'en_attente', -- en_attente, approuvé, payé, annulé
                registration_date DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (player_id) REFERENCES players (id),
                FOREIGN KEY (category_id) REFERENCES categories (id)
            )`);

            // Table des messages de contact
            db.run(`CREATE TABLE IF NOT EXISTS contact_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT,
                category TEXT,
                message TEXT NOT NULL,
                status TEXT DEFAULT 'nouveau', -- nouveau, lu, répondu
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`);

            db.run(`CREATE TABLE IF NOT EXISTS products (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                brand TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL,
                price_gnf INTEGER NOT NULL CHECK(price_gnf >= 0),
                stock_quantity INTEGER NOT NULL DEFAULT 25 CHECK(stock_quantity >= 0),
                image_url TEXT NOT NULL DEFAULT '',
                badge TEXT NOT NULL DEFAULT '',
                badge_style TEXT NOT NULL DEFAULT '',
                sizes TEXT NOT NULL DEFAULT '[]',
                sort_order INTEGER NOT NULL DEFAULT 0,
                is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
                updated_at DATETIME
            )`, (createProductsError) => {
                if (createProductsError) {
                    console.error('Impossible de préparer le catalogue:', createProductsError.message);
                    return;
                }
                db.get('SELECT COUNT(*) AS count FROM products', [], (countError, row) => {
                    if (countError) {
                        console.error('Impossible de vérifier le catalogue:', countError.message);
                        return;
                    }
                    if (row.count > 0) return;

                    const statement = db.prepare(`INSERT INTO products
                        (name, description, brand, category, price_gnf, image_url, badge, badge_style, sizes, sort_order, is_active)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`);
                    catalogSeed.forEach((product) => {
                        statement.run([
                            product.name,
                            product.description || '',
                            product.brand || '',
                            product.category,
                            product.price_gnf,
                            product.image_url || '',
                            product.badge || '',
                            product.badge_style || '',
                            JSON.stringify(product.sizes || []),
                            product.sort_order || 0
                        ]);
                    });
                    statement.finalize((seedError) => {
                        if (seedError) console.error('Erreur lors de l’initialisation du catalogue:', seedError.message);
                    });
                });
            });

            db.run(`CREATE TABLE IF NOT EXISTS gallery_media (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                type TEXT NOT NULL CHECK(type IN ('photo', 'video')),
                category TEXT NOT NULL CHECK(category IN ('match', 'training', 'other')),
                file_name TEXT NOT NULL UNIQUE,
                mime_type TEXT NOT NULL,
                file_size INTEGER NOT NULL,
                is_approved INTEGER NOT NULL DEFAULT 0 CHECK(is_approved IN (0, 1)),
                created_by INTEGER NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (created_by) REFERENCES users (id)
            )`, (createError) => {
                if (createError) {
                    console.error('Impossible de préparer la validation des médias de la galerie:', createError.message);
                }
            });

            db.run(`CREATE TABLE IF NOT EXISTS academy_directors (
                id INTEGER PRIMARY KEY,
                role TEXT NOT NULL,
                fullname TEXT NOT NULL DEFAULT '',
                bio TEXT NOT NULL DEFAULT '',
                photo_url TEXT NOT NULL,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )`);

            const directorStatement = db.prepare(
                'INSERT OR IGNORE INTO academy_directors (id, role, photo_url) VALUES (?, ?, ?)'
            );
            [
                [1, 'Président', '/images/dirigeants/president.svg'],
                [2, 'Vice-président', '/images/dirigeants/vice-president.svg'],
                [3, 'Secrétaire général', '/images/dirigeants/secretaire-general.svg'],
                [4, 'Trésorier', '/images/dirigeants/tresorier.svg'],
                [5, 'Directeur des Affaires intérieures', '/images/dirigeants/affaires-interieures.svg']
            ].forEach((director) => directorStatement.run(director));
            directorStatement.finalize((error) => {
                if (error) console.error('Erreur lors de l’initialisation des dirigeants:', error.message);
            });

            db.run(`CREATE TABLE IF NOT EXISTS gallery_live_stream (
                id INTEGER PRIMARY KEY CHECK(id = 1),
                title TEXT NOT NULL,
                platform TEXT NOT NULL CHECK(platform IN ('youtube', 'facebook')),
                source_url TEXT NOT NULL,
                embed_url TEXT NOT NULL,
                started_by INTEGER NOT NULL,
                started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (started_by) REFERENCES users (id)
            )`);

            // Seeding - Données de démonstration et d'initialisation
            const salt = bcrypt.genSaltSync(10);
            const bootstrapAdminPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;
            const isProduction = process.env.NODE_ENV === 'production';
            let pendingProductionBootstrapTasks = isProduction ? 2 : 0;
            const completeProductionBootstrapTask = (error) => {
                if (!isProduction) return;
                if (error) {
                    console.error('Échec de la sécurisation des comptes de production:', error.message);
                    return;
                }
                pendingProductionBootstrapTasks -= 1;
                if (pendingProductionBootstrapTasks === 0) authenticationBootstrapReady = true;
            };

            if (bootstrapAdminPassword) {
                const hashedAdminPassword = bcrypt.hashSync(bootstrapAdminPassword, salt);
                db.run(`INSERT INTO users (fullname, email, password, role)
                        VALUES ('Administrateur FADY', 'admin@academiefady.com', ?, 'admin')
                        ON CONFLICT(email) DO UPDATE SET password = excluded.password, role = 'admin'`,
                    [hashedAdminPassword], (error) => {
                        if (error) console.error('Impossible de configurer le compte administrateur:', error.message);
                        completeProductionBootstrapTask(error);
                    });
            } else {
                db.get('SELECT id, password FROM users WHERE email = ?', ['admin@academiefady.com'], (err, admin) => {
                    if (err) {
                        console.error('Erreur lors de la vérification du compte administrateur:', err.message);
                        return;
                    }
                    if (admin && bcrypt.compareSync('admin', admin.password)) {
                        db.run("UPDATE users SET role = 'player' WHERE id = ?", [admin.id], (updateError) => {
                            if (updateError) {
                                console.error('Impossible de désactiver le mot de passe administrateur par défaut:', updateError.message);
                                return;
                            }
                            console.warn('Le compte administrateur par défaut a été désactivé. Définissez ADMIN_BOOTSTRAP_PASSWORD pour le configurer.');
                        });
                    }
                });
            }

            if (isProduction) {
                db.all('SELECT id, password FROM users', [], (error, accounts) => {
                    if (error) {
                        completeProductionBootstrapTask(error);
                        return;
                    }

                    const accountsWithDemoPasswords = accounts.filter((account) =>
                        bcrypt.compareSync('coach', account.password) || bcrypt.compareSync('admin', account.password)
                    );
                    if (accountsWithDemoPasswords.length === 0) {
                        completeProductionBootstrapTask();
                        return;
                    }

                    let remainingAccounts = accountsWithDemoPasswords.length;
                    accountsWithDemoPasswords.forEach((account) => {
                        bcrypt.hash(crypto.randomBytes(48).toString('hex'), 10, (hashError, passwordHash) => {
                            if (hashError) {
                                completeProductionBootstrapTask(hashError);
                                return;
                            }

                            db.run('UPDATE users SET password = ? WHERE id = ?', [passwordHash, account.id], (updateError) => {
                                if (updateError) {
                                    completeProductionBootstrapTask(updateError);
                                    return;
                                }
                                remainingAccounts -= 1;
                                if (remainingAccounts === 0) completeProductionBootstrapTask();
                            });
                        });
                    });
                });
            }

            if (!isProduction) {
                const hashedCoachPassword = bcrypt.hashSync('coach', salt);

            // 2. Coachs (users)
            db.run(`INSERT OR IGNORE INTO users (id, fullname, email, password, role) 
                    VALUES (2, 'Coach Jean Dupont', 'jean.dupont@academiefady.com', ?, 'coach')`, 
                    [hashedCoachPassword]);
            db.run(`INSERT OR IGNORE INTO users (id, fullname, email, password, role) 
                    VALUES (3, 'Coach Baldé Ibrahima Sory', 'balde.ibrahima@academiefady.com', ?, 'coach')`, 
                    [hashedCoachPassword]);
            db.run(`INSERT OR IGNORE INTO users (id, fullname, email, password, role) 
                    VALUES (4, 'Coach Camara', 'coach.camara@academiefady.com', ?, 'coach')`, 
                    [hashedCoachPassword]);

            // 3. Coachs (profils)
            db.run(`INSERT OR IGNORE INTO coaches (id, user_id, bio, specialty, experience_years) 
                    VALUES (1, 2, 'Ancien joueur professionnel, spécialiste de la formation de base.', 'U10 / Initiation', 10)`);
            db.run(`INSERT OR IGNORE INTO coaches (id, user_id, bio, specialty, experience_years) 
                    VALUES (2, 3, 'Expert en tactique et technique individuelle pour les jeunes compétiteurs.', 'U14 / Technique', 8)`);
            db.run(`INSERT OR IGNORE INTO coaches (id, user_id, bio, specialty, experience_years) 
                    VALUES (3, 4, 'Préparateur physique agréé, focalisé sur la transition vers le niveau pro.', 'U18 / Élite', 12)`);

            // 4. Équipes
            db.run(`INSERT OR IGNORE INTO teams (id, name, category_id, coach_id) VALUES (1, 'U10-U12', 1, 1)`);
            db.run(`INSERT OR IGNORE INTO teams (id, name, category_id, coach_id) VALUES (2, 'U13-U15', 2, 2)`);
            db.run(`INSERT OR IGNORE INTO teams (id, name, category_id, coach_id) VALUES (3, 'Les Vétérans de Fady', 3, 3)`);

            // 5. Entraînements (lundi, mercredi, vendredi, samedi)
            // Lundi
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (1, 1, 'Lundi', '10h00', '12h00', 'Terrain Sud')`);
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (2, 2, 'Lundi', '16h30', '18h30', 'Terrain Nord')`);
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (3, 3, 'Lundi', '19h00', '20h30', 'Terrain Principal')`);
            // Mercredi
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (4, 1, 'Mercredi', '15h00', '16h00', 'Terrain Sud')`);
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (5, 2, 'Mercredi', '16h30', '17h30', 'Terrain Nord')`);
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (6, 3, 'Mercredi', '18h00', '19h30', 'Terrain Principal')`);
            // Vendredi
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (7, 1, 'Vendredi', '17h00', '18h00', 'Terrain Sud')`);
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (8, 2, 'Vendredi', '18h30', '19h30', 'Terrain Nord')`);
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (9, 3, 'Vendredi', '20h00', '21h30', 'Terrain Principal')`);
            // Samedi
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (10, 3, 'Samedi', '09h00', '11h00', 'Terrain Principal')`);
            db.run(`INSERT OR IGNORE INTO trainings (id, team_id, day_of_week, start_time, end_time, location) VALUES (11, 2, 'Samedi', '14h00', '16h00', 'Terrain Principal')`);
            }

            const trainingDays = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
            const activeTrainingDays = new Set(isProduction ? [] : ['Lundi', 'Mercredi', 'Vendredi', 'Samedi']);
            const trainingDayStatement = db.prepare(
                'INSERT OR IGNORE INTO training_day_settings (day_of_week, is_active) VALUES (?, ?)'
            );
            trainingDays.forEach((day) => trainingDayStatement.run(day, activeTrainingDays.has(day) ? 1 : 0));
            trainingDayStatement.finalize((finalizeError) => {
                if (finalizeError) {
                    rejectDatabaseReady(finalizeError);
                    return;
                }

                runMigrations(db).then(async () => {
                    galleryApprovalSchemaReady = true;
                    if (process.env.NODE_ENV !== 'test') {
                        stopBackupScheduler = await startBackupScheduler({
                            db,
                            directory: process.env.ACADEMIE_BACKUP_DIR
                                || path.join(path.dirname(databasePath), 'backups'),
                            intervalHours: Number(process.env.ACADEMIE_BACKUP_INTERVAL_HOURS || 24),
                            retentionDays: Number(process.env.ACADEMIE_BACKUP_RETENTION_DAYS || 30),
                            onError: (message, error) => console.error(message, error.message)
                        });
                    }
                    resolveDatabaseReady();
                }).catch((migrationError) => {
                    console.error('Échec des migrations de la base de données:', migrationError.message);
                    rejectDatabaseReady(migrationError);
                });
            });
        });
    }
});

function requireAuthenticated(req, res, next) {
    const authorization = req.get('Authorization') || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) {
        return res.status(401).json({ message: 'Session expirée ou invalide. Reconnectez-vous.' });
    }

    db.get(`SELECT u.id, u.fullname, u.email, u.role, s.expires_at
            FROM auth_sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?`, [token], (err, session) => {
        if (err) return res.status(500).json({ message: 'Impossible de vérifier la session.' });
        if (!session) {
            db.run('DELETE FROM auth_sessions WHERE token = ?', [token]);
            return res.status(401).json({ message: 'Session invalide. Reconnectez-vous.' });
        }
        if (session.expires_at <= Date.now()) {
            db.run('DELETE FROM auth_sessions WHERE token = ?', [token]);
            return res.status(401).json({ message: 'Session expirée ou invalide. Reconnectez-vous.' });
        }

        req.user = {
            id: session.id,
            fullname: session.fullname,
            email: session.email,
            role: session.role
        };
        req.authSessionToken = token;
        next();
    });
}

function requireRoles(...roles) {
    return (req, res, next) => {
        requireAuthenticated(req, res, () => {
            if (!roles.includes(req.user.role)) {
                return res.status(403).json({ message: 'Votre rôle ne permet pas cette action.' });
            }
            next();
        });
    };
}

function isAdmin(req, res, next) {
    requireRoles('admin')(req, res, () => {
        next();
    });
}

function requireGalleryAdmin(req, res, next) {
    requireRoles('admin')(req, res, () => {
        req.galleryAdmin = req.user;
        req.gallerySessionToken = req.authSessionToken;
        next();
    });
}

function requireProductionAuthenticationBootstrap(req, res, next) {
    if (!authenticationBootstrapReady) {
        return res.status(503).json({ message: 'Le service de connexion termine son initialisation. Réessayez dans quelques instants.' });
    }
    next();
}

function requireGalleryApprovalSchema(req, res, next) {
    if (!galleryApprovalSchemaReady) {
        return res.status(503).json({ message: 'La galerie termine son initialisation. Réessayez dans quelques instants.' });
    }
    next();
}

// Route d'inscription utilisateur
app.post('/api/register', publicWriteLimiter, async (req, res) => {
    const { fullname, email, password } = req.body;
    const normalizedFullname = typeof fullname === 'string' ? fullname.trim() : '';
    const normalizedEmail = normalizeEmail(email);

    if (!isSafeText(normalizedFullname, 100) || normalizedFullname.length < 2) {
        return res.status(400).json({ message: 'Indiquez un nom complet valide.' });
    }
    if (!isValidEmail(normalizedEmail)) {
        return res.status(400).json({ message: 'Adresse email invalide.' });
    }
    if (!isValidPassword(password)) {
        return res.status(400).json({
            message: 'Le mot de passe doit contenir 12 caractères minimum, une majuscule, une minuscule, un chiffre et un symbole.'
        });
    }

    try {
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const query = `INSERT INTO users (fullname, email, password, role) VALUES (?, ?, ?, 'player')`;
        db.run(query, [normalizedFullname, normalizedEmail, hashedPassword], function(err) {
            if (err) {
                if (err.message.includes('UNIQUE constraint failed')) {
                    return res.status(400).json({ message: 'Cet email est déjà utilisé.' });
                }
                return res.status(500).json({ message: 'Erreur lors de l\'inscription.' });
            }
            res.status(201).json({ message: 'Inscription réussie !', userId: this.lastID });
        });
    } catch (error) {
        res.status(500).json({ message: 'Erreur serveur.' });
    }
});

// Route de connexion
app.post('/api/login', loginLimiter, requireProductionAuthenticationBootstrap, (req, res) => {
    const { email, password } = req.body;
    const normalizedEmail = normalizeEmail(email);

    if (!isValidEmail(normalizedEmail) || typeof password !== 'string' || password.length === 0 || password.length > 128) {
        return res.status(400).json({ message: 'Indiquez une adresse email et un mot de passe valide.' });
    }

    const query = `SELECT * FROM users WHERE email = ?`;
    db.get(query, [normalizedEmail], async (err, user) => {
        if (err) {
            return res.status(500).json({ message: 'Erreur lors de la connexion.' });
        }
        if (!user) {
            return res.status(400).json({ message: 'Identifiants invalides.' });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Identifiants invalides.' });
        }

        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = Date.now() + authSessionLifetime;
        db.run('DELETE FROM auth_sessions WHERE expires_at <= ?', [Date.now()], () => {
            db.run('INSERT INTO auth_sessions (token, user_id, expires_at) VALUES (?, ?, ?)',
                [token, user.id, expiresAt], (sessionError) => {
                    if (sessionError) {
                        console.error('Impossible de créer la session persistante:', sessionError.message);
                        return res.status(500).json({ message: 'Impossible de créer la session.' });
                    }
                    res.json({
                        message: 'Connexion réussie !',
                        user: { id: user.id, fullname: user.fullname, email: user.email, role: user.role },
                        token
                    });
                });
        });
    });
});

app.post('/api/logout', (req, res) => {
    const authorization = req.get('Authorization') || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) return res.json({ message: 'Déconnexion réussie.' });
    db.run('DELETE FROM auth_sessions WHERE token = ?', [token], (error) => {
        if (error) return res.status(500).json({ message: 'Impossible de terminer la session.' });
        res.json({ message: 'Déconnexion réussie.' });
    });
});

app.get('/api/session', requireAuthenticated, (req, res) => {
    res.json(req.user);
});

app.get('/api/directors', (req, res) => {
    db.all(`SELECT id, role, fullname, bio, photo_url
            FROM academy_directors ORDER BY id`, [], (error, directors) => {
        if (error) return res.status(500).json({ message: 'Impossible de charger les dirigeants.' });
        res.json(directors);
    });
});

const directorMimeExtensions = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp'
};

const directorUpload = multer({
    storage: multer.diskStorage({
        destination: directorUploadDirectory,
        filename(req, file, callback) {
            callback(null, `${crypto.randomBytes(18).toString('hex')}${directorMimeExtensions[file.mimetype]}`);
        }
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter(req, file, callback) {
        if (!directorMimeExtensions[file.mimetype]) {
            return callback(new Error('Formats acceptés : JPG, PNG ou WebP.'));
        }
        callback(null, true);
    }
});

function removeDirectorFile(file) {
    if (!file) return;
    fs.unlink(file.path, (error) => {
        if (error && error.code !== 'ENOENT') {
            console.error('Impossible de nettoyer une photo de dirigeant temporaire:', error.message);
        }
    });
}

function handleDirectorUpload(req, res, next) {
    directorUpload.single('photo')(req, res, (error) => {
        if (!error) return next();
        removeDirectorFile(req.file);
        const status = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        const message = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
            ? 'La photo doit faire moins de 5 Mo.'
            : error.message;
        res.status(status).json({ message });
    });
}

function removeStoredDirectorPhoto(photoUrl) {
    const prefix = '/uploads/directors/';
    if (typeof photoUrl !== 'string' || !photoUrl.startsWith(prefix)) return;
    const filename = photoUrl.slice(prefix.length);
    if (!filename || path.basename(filename) !== filename) return;

    fs.unlink(path.join(directorUploadDirectory, filename), (error) => {
        if (error && error.code !== 'ENOENT') {
            console.error('Impossible de supprimer une ancienne photo de dirigeant:', error.message);
        }
    });
}

function validateDirectorFields(body) {
    const fullname = typeof body.fullname === 'string' ? body.fullname.trim() : '';
    const role = typeof body.role === 'string' ? body.role.trim() : '';
    const bio = typeof body.bio === 'string' ? body.bio.trim() : '';
    const validBio = bio.length <= 4000 && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/.test(bio);

    if (!isSafeText(fullname, 120) || !isSafeText(role, 120) || !validBio) {
        return null;
    }
    return { fullname, role, bio };
}

app.post('/api/admin/directors', isAdmin, handleDirectorUpload, (req, res) => {
    const director = validateDirectorFields(req.body);
    const photo = req.file;
    if (!director || !photo || !hasValidMediaSignature(photo)) {
        removeDirectorFile(photo);
        return res.status(400).json({
            message: !photo
                ? 'Ajoutez une photo JPG, PNG ou WebP valide.'
                : 'Vérifiez le nom, le poste, le parcours et le format de la photo.'
        });
    }

    const photoUrl = `/uploads/directors/${photo.filename}`;
    db.run(`INSERT INTO academy_directors (role, fullname, bio, photo_url)
            VALUES (?, ?, ?, ?)`,
    [director.role, director.fullname, director.bio, photoUrl], function(insertError) {
        if (insertError) {
            removeDirectorFile(photo);
            return res.status(500).json({ message: 'Impossible d’ajouter ce dirigeant.' });
        }
        res.status(201).json({
            message: 'Le profil du dirigeant a été ajouté.',
            director: { id: this.lastID, ...director, photo_url: photoUrl }
        });
    });
});

app.put('/api/admin/directors/:id', isAdmin, handleDirectorUpload, (req, res) => {
    const directorId = Number(req.params.id);
    if (!Number.isSafeInteger(directorId) || directorId < 1) {
        removeDirectorFile(req.file);
        return res.status(400).json({ message: 'Identifiant de dirigeant invalide.' });
    }

    const director = validateDirectorFields(req.body);
    const photo = req.file;
    if (!director || (photo && !hasValidMediaSignature(photo))) {
        removeDirectorFile(photo);
        return res.status(400).json({ message: 'Vérifiez le nom, le poste, le parcours et le format de la photo.' });
    }

    db.get('SELECT photo_url FROM academy_directors WHERE id = ?', [directorId], (findError, existing) => {
        if (findError) {
            removeDirectorFile(photo);
            return res.status(500).json({ message: 'Impossible de rechercher ce dirigeant.' });
        }
        if (!existing) {
            removeDirectorFile(photo);
            return res.status(404).json({ message: 'Dirigeant introuvable.' });
        }

        const photoUrl = photo ? `/uploads/directors/${photo.filename}` : existing.photo_url;
        db.run(`UPDATE academy_directors
                SET role = ?, fullname = ?, bio = ?, photo_url = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?`,
        [director.role, director.fullname, director.bio, photoUrl, directorId], (updateError) => {
            if (updateError) {
                removeDirectorFile(photo);
                return res.status(500).json({ message: 'Impossible de modifier ce dirigeant.' });
            }
            if (photo) removeStoredDirectorPhoto(existing.photo_url);
            res.json({
                message: 'Le profil du dirigeant a été mis à jour.',
                director: { id: directorId, ...director, photo_url: photoUrl }
            });
        });
    });
});

app.delete('/api/admin/directors/:id', isAdmin, (req, res) => {
    const directorId = Number(req.params.id);
    if (!Number.isSafeInteger(directorId) || directorId < 1) {
        return res.status(400).json({ message: 'Identifiant de dirigeant invalide.' });
    }

    db.get('SELECT photo_url FROM academy_directors WHERE id = ?', [directorId], (findError, existing) => {
        if (findError) return res.status(500).json({ message: 'Impossible de rechercher ce dirigeant.' });
        if (!existing) return res.status(404).json({ message: 'Dirigeant introuvable.' });

        db.run('DELETE FROM academy_directors WHERE id = ?', [directorId], (deleteError) => {
            if (deleteError) return res.status(500).json({ message: 'Impossible de supprimer ce dirigeant.' });
            removeStoredDirectorPhoto(existing.photo_url);
            res.json({ message: 'Le profil du dirigeant a été supprimé.' });
        });
    });
});

const galleryMimeExtensions = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'video/webm': '.webm'
};

const galleryUpload = multer({
    storage: multer.diskStorage({
        destination: galleryUploadDirectory,
        filename(req, file, callback) {
            callback(null, `${crypto.randomBytes(18).toString('hex')}${galleryMimeExtensions[file.mimetype]}`);
        }
    }),
    limits: { fileSize: 100 * 1024 * 1024, files: 10 },
    fileFilter(req, file, callback) {
        if (!galleryMimeExtensions[file.mimetype]) {
            return callback(new Error('Formats acceptés : JPG, PNG, WebP, MP4 ou WebM.'));
        }
        callback(null, true);
    }
});

function removeGalleryFiles(files) {
    for (const file of files) {
        fs.unlink(path.join(galleryUploadDirectory, file.filename), (error) => {
            if (error && error.code !== 'ENOENT') {
                console.error('Impossible de nettoyer un fichier média temporaire:', error.message);
            }
        });
    }
}

function handleGalleryUpload(req, res, next) {
    galleryUpload.array('media', 10)(req, res, (error) => {
        if (!error) return next();

        removeGalleryFiles(req.files || []);

        const status = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        const message = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
            ? 'Chaque fichier doit faire moins de 100 Mo.'
            : error.message;
        res.status(status).json({ message });
    });
}

function hasValidMediaSignature(file) {
    let bytes;
    try {
        bytes = fs.readFileSync(file.path);
    } catch {
        return false;
    }
    if (file.mimetype === 'image/jpeg') {
        return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    }
    if (file.mimetype === 'image/png') {
        return bytes.length >= 8
            && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte);
    }
    if (file.mimetype === 'image/webp') {
        return bytes.length >= 12
            && bytes.subarray(0, 4).toString('ascii') === 'RIFF'
            && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    if (file.mimetype === 'video/mp4') {
        return bytes.length >= 12
            && bytes.subarray(4, 8).toString('ascii') === 'ftyp';
    }
    if (file.mimetype === 'video/webm') {
        return bytes.length >= 4
            && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
    }
    return false;
}

app.get('/api/gallery/media', requireGalleryApprovalSchema, (req, res) => {
    const { type, category } = req.query;
    if (type && !['photo', 'video'].includes(type)) {
        return res.status(400).json({ message: 'Type de média invalide.' });
    }
    if (category && !['match', 'training', 'other'].includes(category)) {
        return res.status(400).json({ message: 'Catégorie de média invalide.' });
    }

    const conditions = ['is_approved = 1'];
    const parameters = [];
    if (type) {
        conditions.push('type = ?');
        parameters.push(type);
    }
    if (category) {
        conditions.push('category = ?');
        parameters.push(category);
    }
    const where = `WHERE ${conditions.join(' AND ')}`;

    db.all(`SELECT id, title, type, category, file_name, mime_type, created_at
            FROM gallery_media ${where} ORDER BY created_at DESC, id DESC`, parameters, (err, media) => {
        if (err) return res.status(500).json({ message: 'Impossible de charger la galerie.' });
        res.json(media.map((item) => ({
            ...item,
            url: `/uploads/gallery/${encodeURIComponent(item.file_name)}`
        })));
    });
});

app.get('/uploads/gallery/:filename', requireGalleryApprovalSchema, (req, res, next) => {
    const { filename } = req.params;
    if (path.basename(filename) !== filename) {
        return res.status(404).end();
    }

    db.get('SELECT file_name, mime_type FROM gallery_media WHERE file_name = ? AND is_approved = 1', [filename], (err, media) => {
        if (err) return res.status(500).json({ message: 'Impossible de vérifier l’autorisation du média.' });
        if (!media) return res.status(404).end();

        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.type(media.mime_type);
        res.sendFile(path.join(galleryUploadDirectory, media.file_name), (sendError) => {
            if (sendError) next(sendError);
        });
    });
});

app.get('/api/gallery/live', (req, res) => {
    db.get(`SELECT title, platform, source_url, embed_url, started_at
            FROM gallery_live_stream WHERE id = 1`, [], (err, stream) => {
        if (err) return res.status(500).json({ message: 'Impossible de charger le direct.' });
        res.json(stream || null);
    });
});

app.get('/api/admin/gallery/session', requireGalleryAdmin, (req, res) => {
    res.json({ user: { id: req.galleryAdmin.id, role: req.galleryAdmin.role } });
});

app.post('/api/admin/gallery/media', requireGalleryAdmin, requireGalleryApprovalSchema, handleGalleryUpload, async (req, res) => {
    const title = String(req.body.title || '').trim();
    const type = req.body.type;
    const category = req.body.category;
    const files = req.files || [];

    if (!title || title.length > 120 || req.body.consent_confirmed !== 'true'
        || !['photo', 'video'].includes(type)
        || !['match', 'training', 'other'].includes(category) || files.length === 0) {
        removeGalleryFiles(files);
        return res.status(400).json({
            message: req.body.consent_confirmed !== 'true'
                ? 'Confirmez que les autorisations de publication nécessaires ont été vérifiées.'
                : 'Indiquez un titre, un type, une catégorie et au moins un fichier.'
        });
    }

    const expectedMimePrefix = type === 'photo' ? 'image/' : 'video/';
    if (files.some((file) => !file.mimetype.startsWith(expectedMimePrefix)
        || !hasValidMediaSignature(file)
        || (type === 'photo' && (file.size > 12 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)))
        || (type === 'video' && (file.size > 100 * 1024 * 1024 || !['video/mp4', 'video/webm'].includes(file.mimetype))))) {
        removeGalleryFiles(files);
        return res.status(400).json({
            message: type === 'photo'
                ? 'Choisissez uniquement des images JPG, PNG ou WebP de 12 Mo maximum.'
                : 'Choisissez uniquement des vidéos MP4 ou WebM de 100 Mo maximum.'
        });
    }

    try {
        await new Promise((resolve, reject) => {
            db.run('BEGIN IMMEDIATE', (err) => err ? reject(err) : resolve());
        });

        const createdMedia = [];
        for (const [index, file] of files.entries()) {
            const itemTitle = files.length > 1 ? `${title} (${index + 1})` : title;
            const mediaId = await new Promise((resolve, reject) => {
                db.run(`INSERT INTO gallery_media
                        (title, type, category, file_name, mime_type, file_size, is_approved, created_by)
                        VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
                    [itemTitle, type, category, file.filename, file.mimetype, file.size, req.galleryAdmin.id],
                    function(err) {
                        if (err) return reject(err);
                        resolve(this.lastID);
                    });
            });
            createdMedia.push({ id: mediaId, title: itemTitle, type, category });
        }

        await new Promise((resolve, reject) => {
            db.run('COMMIT', (err) => err ? reject(err) : resolve());
        });
        res.status(201).json({ message: 'Médias publiés dans la galerie.', media: createdMedia });
    } catch (error) {
        await new Promise((resolve) => {
            db.run('ROLLBACK', (rollbackError) => {
                if (rollbackError) console.error('Impossible d’annuler la transaction des médias:', rollbackError.message);
                resolve();
            });
        });
        removeGalleryFiles(files);
        console.error('Erreur lors de l’enregistrement des médias de la galerie:', error.message);
        res.status(500).json({ message: 'Impossible de publier les médias.' });
    }
});

app.delete('/api/admin/gallery/media/:id', requireGalleryAdmin, (req, res) => {
    const mediaId = Number(req.params.id);
    if (!Number.isSafeInteger(mediaId) || mediaId < 1) {
        return res.status(400).json({ message: 'Identifiant de média invalide.' });
    }

    db.get('SELECT file_name FROM gallery_media WHERE id = ?', [mediaId], (err, media) => {
        if (err) return res.status(500).json({ message: 'Impossible de charger le média.' });
        if (!media) return res.status(404).json({ message: 'Média introuvable.' });

        const filePath = path.join(galleryUploadDirectory, media.file_name);
        fs.unlink(filePath, (unlinkError) => {
            if (unlinkError && unlinkError.code !== 'ENOENT') {
                return res.status(500).json({ message: 'Impossible de supprimer le fichier média.' });
            }
            db.run('DELETE FROM gallery_media WHERE id = ?', [mediaId], (deleteError) => {
                if (deleteError) return res.status(500).json({ message: 'Impossible de supprimer le média.' });
                res.json({ message: 'Média supprimé.' });
            });
        });
    });
});

function createLiveEmbed(sourceUrl) {
    let url;
    try {
        url = new URL(sourceUrl);
    } catch {
        return null;
    }

    if (url.protocol !== 'https:') return null;

    const youtubeHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
    if (youtubeHosts.has(url.hostname)) {
        const videoId = url.hostname === 'youtu.be'
            ? url.pathname.split('/').filter(Boolean)[0]
            : url.searchParams.get('v') || url.pathname.match(/^\/(?:live|embed|shorts)\/([^/]+)/)?.[1];
        if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
        return {
            platform: 'youtube',
            embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`
        };
    }

    const facebookHosts = new Set(['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.watch']);
    if (facebookHosts.has(url.hostname) && url.pathname.length > 1) {
        return {
            platform: 'facebook',
            embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url.toString())}&show_text=false`
        };
    }

    return null;
}

app.put('/api/admin/gallery/live', requireGalleryAdmin, (req, res) => {
    const title = String(req.body.title || '').trim();
    const sourceUrl = String(req.body.url || '').trim();
    const embed = createLiveEmbed(sourceUrl);

    if (!title || title.length > 120 || !embed) {
        return res.status(400).json({
            message: 'Indiquez un titre et un lien de direct YouTube ou Facebook valide en HTTPS.'
        });
    }

    db.run(`INSERT INTO gallery_live_stream (id, title, platform, source_url, embed_url, started_by)
            VALUES (1, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                platform = excluded.platform,
                source_url = excluded.source_url,
                embed_url = excluded.embed_url,
                started_by = excluded.started_by,
                started_at = CURRENT_TIMESTAMP`,
        [title, embed.platform, sourceUrl, embed.embedUrl, req.galleryAdmin.id], (err) => {
            if (err) return res.status(500).json({ message: 'Impossible de démarrer le direct.' });
            res.status(201).json({ message: 'Le direct est publié.', platform: embed.platform });
        });
});

app.delete('/api/admin/gallery/live', requireGalleryAdmin, (req, res) => {
    db.run('DELETE FROM gallery_live_stream WHERE id = 1', [], (err) => {
        if (err) return res.status(500).json({ message: 'Impossible d’arrêter le direct.' });
        res.json({ message: 'Le direct est arrêté.' });
    });
});

// Route pour le formulaire de contact
app.post('/api/contact', publicWriteLimiter, (req, res) => {
    const { name, email, phone, category, message } = req.body;
    const normalizedEmail = normalizeEmail(email);
    const normalizedName = typeof name === 'string' ? name.trim() : '';
    const normalizedMessage = typeof message === 'string' ? message.trim() : '';
    const normalizedPhone = typeof phone === 'string' ? phone.trim() : '';
    const normalizedCategory = typeof category === 'string' ? category.trim() : '';

    if (!isSafeText(normalizedName, 100) || !isValidEmail(normalizedEmail) || !isSafeText(normalizedMessage, 2000)) {
        return res.status(400).json({ message: 'Veuillez remplir les champs obligatoires (nom, email, message).' });
    }
    if (normalizedPhone.length > 30 || normalizedCategory.length > 50) {
        return res.status(400).json({ message: 'Téléphone ou catégorie invalide.' });
    }

    const query = `INSERT INTO contact_messages (name, email, phone, category, message) VALUES (?, ?, ?, ?, ?)`;
    db.run(query, [normalizedName, normalizedEmail, normalizedPhone || null, normalizedCategory || null, normalizedMessage], function(err) {
        if (err) {
            return res.status(500).json({ message: 'Erreur lors de l\'envoi du message.' });
        }
        res.status(201).json({ message: 'Message envoyé avec succès !', contactId: this.lastID });
    });
});

// --- ROUTES DYNAMIQUES ET DE PROFIL ---

// 1. Obtenir les catégories
function parseGnfAmount(value) {
    const amount = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value;
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > 100000000) return null;
    return amount;
}

function isPublicHttpUrl(value) {
    if (!value) return true;
    if (/^\/(images|uploads\/products)\/[A-Za-z0-9/_-]+\.(svg|png|jpg|jpeg|webp)$/i.test(value)) {
        return !value.includes('..');
    }
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
        return false;
    }
}

function parseStockQuantity(value) {
    if (value === undefined || value === null || value === '') return null;
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isSafeInteger(numeric) || numeric < 0 || numeric > 100000) return null;
    return numeric;
}

function normalizeSizesInput(value) {
    const rawList = Array.isArray(value)
        ? value
        : (typeof value === 'string' ? value.split(',') : []);
    return rawList
        .map((item) => String(item || '').trim())
        .filter((item) => item.length > 0 && item.length <= 20 && !/[<>]/.test(item))
        .slice(0, 12);
}

function presentProduct(row, includeActive) {
    let sizes = [];
    try {
        const parsed = JSON.parse(row.sizes || '[]');
        if (Array.isArray(parsed)) sizes = parsed.map((size) => String(size));
    } catch {
        sizes = [];
    }
    const product = {
        id: row.id,
        name: row.name,
        description: row.description || '',
        brand: row.brand || '',
        category: row.category,
        price_gnf: row.price_gnf,
        stock_quantity: Number.isSafeInteger(Number(row.stock_quantity)) ? Number(row.stock_quantity) : 0,
        currency: 'GNF',
        image_url: row.image_url || '',
        badge: row.badge || '',
        badge_style: row.badge_style || '',
        sizes,
        sort_order: row.sort_order
    };
    if (includeActive) product.is_active = row.is_active === 1;
    return product;
}

function presentCategory(row) {
    return {
        ...row,
        price_per_month: row.price_per_month,
        price_gnf: row.price_per_month,
        currency: 'GNF'
    };
}

app.get('/api/categories', (req, res) => {
    db.all('SELECT * FROM categories', [], (err, rows) => {
        if (err) return res.status(500).json({ message: err.message });
        res.json(rows.map(presentCategory));
    });
});

app.get('/api/products', (req, res) => {
    db.all('SELECT * FROM products WHERE is_active = 1 ORDER BY sort_order, id', [], (err, rows) => {
        if (err) return res.status(500).json({ message: 'Impossible de charger le catalogue.' });
        res.json(rows.map((row) => presentProduct(row, false)));
    });
});

app.get('/api/admin/products', isAdmin, (req, res) => {
    db.all('SELECT * FROM products ORDER BY sort_order, id', [], (err, rows) => {
        if (err) return res.status(500).json({ message: 'Impossible de charger les articles.' });
        res.json(rows.map((row) => presentProduct(row, true)));
    });
});

app.post('/api/admin/products', isAdmin, (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const brand = typeof req.body.brand === 'string' ? req.body.brand.trim() : '';
    const category = req.body.category;
    const price = parseGnfAmount(req.body.price_gnf);
    const stockQuantity = Object.prototype.hasOwnProperty.call(req.body, 'stock_quantity')
        ? parseStockQuantity(req.body.stock_quantity)
        : 25;
    const imageUrl = typeof req.body.image_url === 'string' ? req.body.image_url.trim() : '';
    const badge = typeof req.body.badge === 'string' ? req.body.badge.trim().slice(0, 40) : '';
    const badgeStyle = typeof req.body.badge_style === 'string' && productBadgeStyles.has(req.body.badge_style)
        ? req.body.badge_style
        : '';
    const sizes = normalizeSizesInput(req.body.sizes);
    if (!name || name.length > 160) return res.status(400).json({ message: 'Indiquez le nom de l’article.' });
    if (description.length > 500) return res.status(400).json({ message: 'La description est trop longue.' });
    if (brand.length > 80) return res.status(400).json({ message: 'La marque est trop longue.' });
    if (!productCategories.includes(category)) return res.status(400).json({ message: 'Choisissez une catégorie du catalogue.' });
    if (price === null) return res.status(400).json({ message: 'Indiquez un prix entier en francs guinéens.' });
    if (stockQuantity === null) return res.status(400).json({ message: 'Indiquez un stock entier entre 0 et 100 000.' });
    if (!isPublicHttpUrl(imageUrl) || imageUrl.length > 500) return res.status(400).json({ message: 'L’adresse de l’image est invalide.' });

    db.run(`INSERT INTO products (name, description, brand, category, price_gnf, stock_quantity, image_url, badge, badge_style, sizes, sort_order, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM products), CURRENT_TIMESTAMP)`,
        [name, description, brand, category, price, stockQuantity, imageUrl, badge, badgeStyle, JSON.stringify(sizes)], function(err) {
            if (err) return res.status(500).json({ message: 'Impossible d’ajouter cet article.' });
            res.status(201).json({ message: 'Article ajouté au catalogue.', productId: this.lastID });
        });
});

app.put('/api/admin/products/:id', isAdmin, (req, res) => {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId)) return res.status(400).json({ message: 'Article introuvable.' });

    const fields = [];
    const values = [];
    if (Object.prototype.hasOwnProperty.call(req.body, 'price_gnf')) {
        const price = parseGnfAmount(req.body.price_gnf);
        if (price === null) return res.status(400).json({ message: 'Indiquez un prix entier en francs guinéens.' });
        fields.push('price_gnf = ?');
        values.push(price);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'stock_quantity')) {
        const stockQuantity = parseStockQuantity(req.body.stock_quantity);
        if (stockQuantity === null) return res.status(400).json({ message: 'Indiquez un stock entier entre 0 et 100 000.' });
        fields.push('stock_quantity = ?');
        values.push(stockQuantity);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'is_active')) {
        if (typeof req.body.is_active !== 'boolean') return res.status(400).json({ message: 'Indiquez si l’article est visible.' });
        fields.push('is_active = ?');
        values.push(req.body.is_active ? 1 : 0);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'name')) {
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        if (!name || name.length > 160) return res.status(400).json({ message: 'Indiquez le nom de l’article.' });
        fields.push('name = ?');
        values.push(name);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'brand')) {
        const brand = typeof req.body.brand === 'string' ? req.body.brand.trim() : '';
        if (brand.length > 80) return res.status(400).json({ message: 'La marque est trop longue.' });
        fields.push('brand = ?');
        values.push(brand);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'description')) {
        const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
        if (description.length > 500) return res.status(400).json({ message: 'La description est trop longue.' });
        fields.push('description = ?');
        values.push(description);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'image_url')) {
        const imageUrl = typeof req.body.image_url === 'string' ? req.body.image_url.trim() : '';
        if (!isPublicHttpUrl(imageUrl) || imageUrl.length > 500) return res.status(400).json({ message: 'L’adresse de l’image est invalide.' });
        fields.push('image_url = ?');
        values.push(imageUrl);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'badge')) {
        const badge = typeof req.body.badge === 'string' ? req.body.badge.trim().slice(0, 40) : '';
        fields.push('badge = ?');
        values.push(badge);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'badge_style')) {
        const badgeStyle = typeof req.body.badge_style === 'string' && productBadgeStyles.has(req.body.badge_style)
            ? req.body.badge_style
            : '';
        fields.push('badge_style = ?');
        values.push(badgeStyle);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'sizes')) {
        fields.push('sizes = ?');
        values.push(JSON.stringify(normalizeSizesInput(req.body.sizes)));
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'category')) {
        if (!productCategories.includes(req.body.category)) return res.status(400).json({ message: 'Choisissez une catégorie du catalogue.' });
        fields.push('category = ?');
        values.push(req.body.category);
    }
    if (!fields.length) return res.status(400).json({ message: 'Aucune modification à enregistrer.' });

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(productId);
    db.run(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`, values, function(err) {
        if (err) return res.status(500).json({ message: 'Impossible de modifier cet article.' });
        if (this.changes === 0) return res.status(404).json({ message: 'Article introuvable.' });
        res.json({ message: 'Article mis à jour.' });
    });
});

app.delete('/api/admin/products/:id', isAdmin, (req, res) => {
    const productId = Number(req.params.id);
    if (!Number.isSafeInteger(productId) || productId < 1) {
        return res.status(400).json({ message: 'Identifiant d’article invalide.' });
    }
    db.get('SELECT COUNT(*) AS count FROM shop_order_items WHERE product_id = ?', [productId], (err, row) => {
        if (err) return res.status(500).json({ message: 'Impossible de vérifier les commandes liées.' });
        if (row && row.count > 0) {
            db.run('UPDATE products SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [productId], function(archiveErr) {
                if (archiveErr) return res.status(500).json({ message: 'Impossible de masquer cet article.' });
                if (this.changes === 0) return res.status(404).json({ message: 'Article introuvable.' });
                res.json({ message: 'Article archivé (déjà présent dans des commandes).', archived: true });
            });
            return;
        }
        db.run('DELETE FROM products WHERE id = ?', [productId], function(deleteErr) {
            if (deleteErr) return res.status(500).json({ message: 'Impossible de supprimer cet article.' });
            if (this.changes === 0) return res.status(404).json({ message: 'Article introuvable.' });
            res.json({ message: 'Article supprimé du catalogue.', deleted: true });
        });
    });
});

registerShopOrderRoutes(app, { db, isAdmin, requireAuthenticated, publicWriteLimiter });
registerNewsAndMatchRoutes(app, { db, isAdmin });

// Upload et suppression de l'image d'une actualité (réservé à l'administrateur)
const newsImageUpload = multer({
    storage: multer.diskStorage({
        destination: newsUploadDirectory,
        filename(req, file, callback) {
            const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype];
            callback(null, `${crypto.randomBytes(18).toString('hex')}${ext}`);
        }
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter(req, file, callback) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
            return callback(new Error('Formats acceptés : JPG, PNG ou WebP.'));
        }
        callback(null, true);
    }
});

function removeNewsImageFile(file) {
    if (file?.path) {
        fs.unlink(file.path, (error) => {
            if (error && error.code !== 'ENOENT') console.error('Suppression temporaire image actualité:', error.message);
        });
    }
}

function removeStoredNewsImage(imageUrl) {
    const prefix = '/uploads/news/';
    if (typeof imageUrl !== 'string' || !imageUrl.startsWith(prefix)) return;
    const filename = imageUrl.slice(prefix.length);
    if (!/^[a-f0-9]{36}\.(jpg|png|webp)$/.test(filename)) return;
    fs.unlink(path.join(newsUploadDirectory, filename), (error) => {
        if (error && error.code !== 'ENOENT') console.error('Suppression ancienne image actualité:', error.message);
    });
}

function handleNewsImageUpload(req, res, next) {
    newsImageUpload.single('image')(req, res, (error) => {
        if (error) {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? 'L’image ne doit pas dépasser 5 Mo.'
                : error.message || 'Le fichier image est invalide.';
            return res.status(400).json({ message });
        }
        next();
    });
}

app.post('/api/admin/news/:id/image', isAdmin, handleNewsImageUpload, (req, res) => {
    const newsId = Number(req.params.id);
    const file = req.file;
    if (!Number.isSafeInteger(newsId) || newsId < 1) {
        removeNewsImageFile(file);
        return res.status(400).json({ message: 'Identifiant d’actualité invalide.' });
    }
    if (!file || !hasValidMediaSignature(file)) {
        removeNewsImageFile(file);
        return res.status(400).json({ message: 'Ajoutez une image JPG, PNG ou WebP valide.' });
    }

    db.get('SELECT image_url FROM news_articles WHERE id = ?', [newsId], (findErr, article) => {
        if (findErr) {
            removeNewsImageFile(file);
            return res.status(500).json({ message: 'Impossible de rechercher cette actualité.' });
        }
        if (!article) {
            removeNewsImageFile(file);
            return res.status(404).json({ message: 'Actualité introuvable.' });
        }
        const imageUrl = `/uploads/news/${file.filename}`;
        db.run('UPDATE news_articles SET image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [imageUrl, newsId], (updateErr) => {
            if (updateErr) {
                removeNewsImageFile(file);
                return res.status(500).json({ message: 'Impossible d’enregistrer l’image.' });
            }
            removeStoredNewsImage(article.image_url);
            res.json({ message: 'Image de l’actualité mise à jour.', image_url: imageUrl });
        });
    });
});

app.delete('/api/admin/news/:id/image', isAdmin, (req, res) => {
    const newsId = Number(req.params.id);
    if (!Number.isSafeInteger(newsId) || newsId < 1) {
        return res.status(400).json({ message: 'Identifiant d’actualité invalide.' });
    }
    db.get('SELECT image_url FROM news_articles WHERE id = ?', [newsId], (findErr, article) => {
        if (findErr) return res.status(500).json({ message: 'Impossible de rechercher cette actualité.' });
        if (!article) return res.status(404).json({ message: 'Actualité introuvable.' });
        db.run("UPDATE news_articles SET image_url = '', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [newsId], (updateErr) => {
            if (updateErr) return res.status(500).json({ message: 'Impossible de retirer l’image.' });
            removeStoredNewsImage(article.image_url);
            res.json({ message: 'Image retirée.' });
        });
    });
});
registerSubscriptionRoutes(app, { db, isAdmin, publicWriteLimiter });

// Upload et suppression de la photo d'un produit (réservé à l'administrateur)
const productMimeExtensions = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp'
};

const productImageUpload = multer({
    storage: multer.diskStorage({
        destination: productUploadDirectory,
        filename(req, file, callback) {
            callback(null, `${crypto.randomBytes(18).toString('hex')}${productMimeExtensions[file.mimetype]}`);
        }
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter(req, file, callback) {
        if (!productMimeExtensions[file.mimetype]) {
            return callback(new Error('Formats acceptés : JPG, PNG ou WebP.'));
        }
        callback(null, true);
    }
});

function removeProductImageFile(file) {
    if (file?.path) {
        fs.unlink(file.path, (error) => {
            if (error && error.code !== 'ENOENT') {
                console.error('Impossible de supprimer une photo de produit temporaire:', error.message);
            }
        });
    }
}

function removeStoredProductImage(imageUrl) {
    const prefix = '/uploads/products/';
    if (typeof imageUrl !== 'string' || !imageUrl.startsWith(prefix)) return;
    const filename = imageUrl.slice(prefix.length);
    if (!/^[a-f0-9]{36}\.(jpg|png|webp)$/.test(filename)) return;
    fs.unlink(path.join(productUploadDirectory, filename), (error) => {
        if (error && error.code !== 'ENOENT') {
            console.error('Impossible de supprimer une ancienne photo de produit:', error.message);
        }
    });
}

function handleProductImageUpload(req, res, next) {
    productImageUpload.single('photo')(req, res, (error) => {
        if (error) {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? 'La photo ne doit pas dépasser 5 Mo.'
                : error.message || 'Le fichier image est invalide.';
            return res.status(400).json({ message });
        }
        next();
    });
}

app.post('/api/admin/products/:id/image', isAdmin, handleProductImageUpload, (req, res) => {
    const productId = Number(req.params.id);
    const photo = req.file;
    if (!Number.isSafeInteger(productId) || productId < 1) {
        removeProductImageFile(photo);
        return res.status(400).json({ message: 'Identifiant de produit invalide.' });
    }
    if (!photo || !hasValidMediaSignature(photo)) {
        removeProductImageFile(photo);
        return res.status(400).json({ message: 'Ajoutez une image JPG, PNG ou WebP valide.' });
    }

    db.get('SELECT image_url FROM products WHERE id = ?', [productId], (findError, product) => {
        if (findError) {
            removeProductImageFile(photo);
            return res.status(500).json({ message: 'Impossible de rechercher cet article.' });
        }
        if (!product) {
            removeProductImageFile(photo);
            return res.status(404).json({ message: 'Article introuvable.' });
        }

        const imageUrl = `/uploads/products/${photo.filename}`;
        db.run('UPDATE products SET image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [imageUrl, productId], (updateError) => {
            if (updateError) {
                removeProductImageFile(photo);
                return res.status(500).json({ message: 'Impossible d’enregistrer la photo du produit.' });
            }
            removeStoredProductImage(product.image_url);
            res.json({ message: 'Photo du produit mise à jour.', image_url: imageUrl });
        });
    });
});

app.delete('/api/admin/products/:id/image', isAdmin, (req, res) => {
    const productId = Number(req.params.id);
    if (!Number.isSafeInteger(productId) || productId < 1) {
        return res.status(400).json({ message: 'Identifiant de produit invalide.' });
    }
    db.get('SELECT image_url FROM products WHERE id = ?', [productId], (findError, product) => {
        if (findError) return res.status(500).json({ message: 'Impossible de rechercher cet article.' });
        if (!product) return res.status(404).json({ message: 'Article introuvable.' });
        db.run("UPDATE products SET image_url = '', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [productId], (updateError) => {
            if (updateError) return res.status(500).json({ message: 'Impossible de retirer la photo du produit.' });
            removeStoredProductImage(product.image_url);
            res.json({ message: 'Photo du produit retirée.' });
        });
    });
});

app.put('/api/admin/categories/:id', isAdmin, (req, res) => {
    const categoryId = Number(req.params.id);
    const price = parseGnfAmount(req.body.price_gnf);
    if (!Number.isInteger(categoryId) || price === null) {
        return res.status(400).json({ message: 'Indiquez une cotisation entière en francs guinéens.' });
    }

    db.run('UPDATE categories SET price_per_month = ? WHERE id = ?', [price, categoryId], function(err) {
        if (err) return res.status(500).json({ message: 'Impossible de modifier cette cotisation.' });
        if (this.changes === 0) return res.status(404).json({ message: 'Catégorie introuvable.' });
        res.json({ message: 'Cotisation mise à jour.', price_gnf: price, currency: 'GNF' });
    });
});

// 2. Obtenir les équipes (avec détails)
app.get('/api/teams', (req, res) => {
    const query = `
        SELECT t.id, t.name, t.coach_photo_url, c.name AS category_name, u.fullname AS coach_name,
               (SELECT COUNT(*) FROM players p WHERE p.team_id = t.id) AS player_count
        FROM teams t
        LEFT JOIN categories c ON t.category_id = c.id
        LEFT JOIN coaches co ON t.coach_id = co.id
        LEFT JOIN users u ON co.user_id = u.id
    `;
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ message: err.message });
        res.json(rows);
    });
});

// 3. Obtenir les entraînements (avec équipe)
app.get('/api/training-days', (req, res) => {
    db.all(`SELECT day_of_week, is_active
            FROM training_day_settings
            ORDER BY CASE day_of_week
                WHEN 'Lundi' THEN 1 WHEN 'Mardi' THEN 2 WHEN 'Mercredi' THEN 3
                WHEN 'Jeudi' THEN 4 WHEN 'Vendredi' THEN 5 WHEN 'Samedi' THEN 6
                WHEN 'Dimanche' THEN 7 ELSE 8 END`, [], (err, rows) => {
        if (err) return res.status(500).json({ message: 'Impossible de charger les jours d’entraînement.' });
        res.json(rows);
    });
});

app.get('/api/trainings', (req, res) => {
    const query = `
        SELECT tr.id, tr.day_of_week, tr.start_time, tr.end_time, tr.location,
               COALESCE(settings.is_active, 0) AS is_active, t.name AS team_name
        FROM trainings tr
        LEFT JOIN teams t ON tr.team_id = t.id
        LEFT JOIN training_day_settings settings ON settings.day_of_week = tr.day_of_week
        ORDER BY CASE tr.day_of_week
            WHEN 'Lundi' THEN 1 WHEN 'Mardi' THEN 2 WHEN 'Mercredi' THEN 3
            WHEN 'Jeudi' THEN 4 WHEN 'Vendredi' THEN 5 WHEN 'Samedi' THEN 6
            WHEN 'Dimanche' THEN 7 ELSE 8 END, tr.start_time
    `;
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ message: err.message });
        res.json(rows);
    });
});

app.put('/api/admin/training-days', isAdmin, (req, res) => {
    const { day_of_week, is_active } = req.body;
    const validDays = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
    if (!validDays.includes(day_of_week) || typeof is_active !== 'boolean') {
        return res.status(400).json({ message: 'Jour ou état du calendrier invalide.' });
    }

    db.run(`INSERT INTO training_day_settings (day_of_week, is_active) VALUES (?, ?)
            ON CONFLICT(day_of_week) DO UPDATE SET is_active = excluded.is_active`,
        [day_of_week, is_active ? 1 : 0], (err) => {
            if (err) return res.status(500).json({ message: 'Impossible de modifier ce jour du calendrier.' });
            res.json({ message: `${day_of_week} ${is_active ? 'activé' : 'désactivé'} dans le calendrier.` });
        });
});

// Paramètres publics du club (étoiles / trophées)
function parseTrophyStars(rawValue) {
    const parsed = Number.parseInt(rawValue, 10);
    if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 50) return 2;
    return parsed;
}

app.get('/api/settings', (req, res) => {
    db.get("SELECT value FROM club_settings WHERE key = 'trophy_stars'", [], (err, row) => {
        if (err) return res.status(500).json({ message: 'Impossible de charger les paramètres du club.' });
        res.json({ trophy_stars: row ? parseTrophyStars(row.value) : 2 });
    });
});

app.put('/api/admin/settings', isAdmin, (req, res) => {
    const rawStars = req.body?.trophy_stars;
    const trophyStars = typeof rawStars === 'number' ? rawStars : Number(rawStars);
    if (rawStars === '' || rawStars === null || rawStars === undefined
        || !Number.isSafeInteger(trophyStars) || trophyStars < 0 || trophyStars > 50) {
        return res.status(400).json({
            message: 'Le nombre d’étoiles (trophées) doit être un entier compris entre 0 et 50.'
        });
    }

    db.run(`INSERT INTO club_settings (key, value, updated_at)
            VALUES ('trophy_stars', ?, CURRENT_TIMESTAMP)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`,
        [String(trophyStars)], (err) => {
            if (err) return res.status(500).json({ message: 'Impossible d’enregistrer le nombre d’étoiles.' });
            const label = trophyStars > 1 ? 'étoiles' : 'étoile';
            const trophyLabel = trophyStars > 1 ? 'trophées' : 'trophée';
            res.json({
                message: `Paramètre mis à jour : ${trophyStars} ${label} (${trophyStars} ${trophyLabel}).`,
                trophy_stars: trophyStars
            });
        });
});

// 4. Obtenir le profil de l'utilisateur connecté (Joueur ou Coach)
app.get('/api/profile', requireRoles('player', 'parent', 'coach', 'admin'), (req, res) => {
    const userId = req.user.id;

    if (req.user.role === 'coach') {
        db.get('SELECT * FROM coaches WHERE user_id = ?', [userId], (err, coach) => {
            if (err) return res.status(500).json({ message: 'Erreur serveur.' });
            res.json({ user: req.user, coach: coach || null });
        });
    } else {
        db.get(`
            SELECT p.*, i.status AS inscription_status, i.id AS inscription_id, c.name AS category_name,
                   c.price_per_month AS category_price, t.name AS team_name
            FROM players p
            LEFT JOIN inscriptions i ON p.id = i.player_id
            LEFT JOIN categories c ON p.category_id = c.id
            LEFT JOIN teams t ON p.team_id = t.id
            WHERE p.user_id = ?
        `, [userId], (err, player) => {
            if (err) return res.status(500).json({ message: 'Erreur serveur.' });
            res.json({ user: req.user, player: player || null });
        });
    }
});

app.get('/api/payments', requireRoles('player', 'parent'), (req, res) => {
    db.get('SELECT id FROM players WHERE user_id = ?', [req.user.id], (playerError, player) => {
        if (playerError) return res.status(500).json({ message: 'Impossible de charger le dossier joueur.' });
        if (!player) return res.status(404).json({ message: 'Complétez d’abord votre profil joueur.' });

        db.all(`SELECT id, period_month, amount_gnf, method, reference, status,
                       receipt_number, review_note, created_at, paid_at
                FROM membership_payments
                WHERE player_id = ?
                ORDER BY period_month DESC, id DESC`, [player.id], (error, payments) => {
            if (error) return res.status(500).json({ message: 'Impossible de charger l’historique des paiements.' });
            res.setHeader('Cache-Control', 'no-store');
            res.json(payments);
        });
    });
});

app.post('/api/payments', requireRoles('player', 'parent'), (req, res) => {
    const { period_month, method, reference } = req.body;
    const validMethods = ['cash', 'mobile_money', 'bank_transfer'];
    const periodMatch = typeof period_month === 'string'
        ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period_month)
        : null;
    const currentMonth = new Date().toISOString().slice(0, 7);
    const minimumMonthDate = new Date(`${currentMonth}-01T00:00:00.000Z`);
    minimumMonthDate.setUTCMonth(minimumMonthDate.getUTCMonth() - 11);
    const minimumMonth = minimumMonthDate.toISOString().slice(0, 7);

    if (!periodMatch || period_month < minimumMonth || period_month > currentMonth) {
        return res.status(400).json({ message: 'Choisissez une période des 12 derniers mois.' });
    }
    if (!validMethods.includes(method)) {
        return res.status(400).json({ message: 'Mode de paiement invalide.' });
    }
    if (reference !== undefined && reference !== null
        && (typeof reference !== 'string' || reference.trim().length > 100
            || /[\u0000-\u001F\u007F<>]/.test(reference))) {
        return res.status(400).json({ message: 'La référence de paiement est invalide.' });
    }

    db.get(`SELECT p.id AS player_id, i.status AS inscription_status, c.price_per_month
            FROM players p
            LEFT JOIN inscriptions i ON i.player_id = p.id
            LEFT JOIN categories c ON c.id = p.category_id
            WHERE p.user_id = ?`, [req.user.id], (playerError, player) => {
        if (playerError) return res.status(500).json({ message: 'Impossible de vérifier le dossier joueur.' });
        if (!player) return res.status(404).json({ message: 'Complétez d’abord votre profil joueur.' });
        if (player.inscription_status !== 'approuvé') {
            return res.status(409).json({ message: 'Votre inscription doit être approuvée avant une demande de cotisation.' });
        }

        const amount = Number(player.price_per_month);
        if (!Number.isSafeInteger(amount) || amount <= 0) {
            return res.status(409).json({ message: 'Aucun tarif mensuel valide n’est configuré pour votre catégorie.' });
        }

        db.run(`INSERT INTO membership_payments (player_id, period_month, amount_gnf, method, reference)
                VALUES (?, ?, ?, ?, ?)`,
        [player.player_id, period_month, amount, method, typeof reference === 'string' ? reference.trim() || null : null],
        function(insertError) {
            if (insertError?.code === 'SQLITE_CONSTRAINT') {
                return res.status(409).json({ message: 'Une demande est déjà en cours ou cette période est déjà payée.' });
            }
            if (insertError) return res.status(500).json({ message: 'Impossible d’enregistrer la demande de paiement.' });
            res.status(201).json({
                message: 'Demande enregistrée. Elle sera vérifiée par l’administration.',
                paymentId: this.lastID,
                amount_gnf: amount,
                currency: 'GNF'
            });
        });
    });
});

app.get('/api/payments/:id/receipt', requireRoles('player', 'parent', 'admin'), (req, res) => {
    const paymentId = Number(req.params.id);
    if (!Number.isSafeInteger(paymentId) || paymentId < 1) {
        return res.status(400).json({ message: 'Identifiant de paiement invalide.' });
    }

    const ownerFilter = req.user.role === 'admin' ? '' : 'AND u.id = ?';
    const parameters = req.user.role === 'admin' ? [paymentId] : [paymentId, req.user.id];
    db.get(`SELECT mp.receipt_number, mp.period_month, mp.amount_gnf,
                   mp.method, mp.reference, mp.paid_at,
                   p.firstname, p.lastname, u.fullname, u.email
            FROM membership_payments mp
            JOIN players p ON p.id = mp.player_id
            JOIN users u ON u.id = p.user_id
            WHERE mp.id = ? AND mp.status = 'paid' ${ownerFilter}`,
    parameters, (error, receipt) => {
        if (error) return res.status(500).json({ message: 'Impossible de charger le reçu.' });
        if (!receipt) return res.status(404).json({ message: 'Reçu introuvable ou paiement non confirmé.' });
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ...receipt, currency: 'GNF' });
    });
});

// 5. Enregistrer ou mettre à jour le profil (Joueur ou Coach)
app.post('/api/profile', requireRoles('player', 'parent', 'coach'), (req, res) => {
    const userId = req.user.id;

    if (req.user.role === 'coach') {
        const { bio, specialty, experience_years } = req.body;
        if (!isSafeText(bio, 1000) || !isSafeText(specialty, 100)
            || !Number.isSafeInteger(Number(experience_years))
            || Number(experience_years) < 0 || Number(experience_years) > 80) {
            return res.status(400).json({ message: 'Vérifiez les informations du profil entraîneur.' });
        }
        db.get('SELECT id FROM coaches WHERE user_id = ?', [userId], (err, coachRow) => {
            if (err) return res.status(500).json({ message: 'Erreur de recherche.' });
            if (coachRow) {
                db.run('UPDATE coaches SET bio = ?, specialty = ?, experience_years = ? WHERE user_id = ?',
                    [bio, specialty, experience_years, userId], (updateError) => {
                        if (updateError) return res.status(500).json({ message: 'Erreur de mise à jour.' });
                        res.json({ message: 'Profil entraîneur mis à jour !' });
                    });
            } else {
                db.run('INSERT INTO coaches (user_id, bio, specialty, experience_years) VALUES (?, ?, ?, ?)',
                    [userId, bio, specialty, experience_years], (insertError) => {
                        if (insertError) return res.status(500).json({ message: 'Erreur de création.' });
                        res.status(201).json({ message: 'Profil entraîneur créé !' });
                    });
            }
        });
    } else {
        const { firstname, lastname, birth_date, position, category_id } = req.body;
        if (!isSafeText(firstname, 60) || !isSafeText(lastname, 60)
            || !isSafeText(position, 50) || !Number.isSafeInteger(Number(category_id))
            || typeof birth_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birth_date)) {
            return res.status(400).json({ message: 'Vérifiez les informations du profil joueur.' });
        }
        const birthDate = new Date(`${birth_date}T00:00:00Z`);
        if (Number.isNaN(birthDate.getTime()) || birthDate.toISOString().slice(0, 10) !== birth_date) {
            return res.status(400).json({ message: 'Date de naissance invalide.' });
        }
        db.get('SELECT id FROM players WHERE user_id = ?', [userId], (err, playerRow) => {
            if (err) return res.status(500).json({ message: 'Erreur de recherche.' });
            if (playerRow) {
                const playerId = playerRow.id;
                db.run('UPDATE players SET firstname = ?, lastname = ?, birth_date = ?, position = ?, category_id = ? WHERE user_id = ?',
                    [firstname, lastname, birth_date, position, category_id, userId], (updateError) => {
                        if (updateError) return res.status(500).json({ message: 'Erreur de mise à jour.' });
                        db.run('UPDATE inscriptions SET category_id = ? WHERE player_id = ?', [category_id, playerId], (inscriptionError) => {
                            if (inscriptionError) return res.status(500).json({ message: 'Erreur de mise à jour de l’inscription.' });
                            res.json({ message: 'Profil joueur mis à jour !', playerId });
                        });
                    });
            } else {
                db.run('INSERT INTO players (user_id, firstname, lastname, birth_date, position, category_id) VALUES (?, ?, ?, ?, ?, ?)',
                    [userId, firstname, lastname, birth_date, position, category_id], function(insertError) {
                        if (insertError) return res.status(500).json({ message: 'Erreur de création.' });
                        const newPlayerId = this.lastID;
                        db.run('INSERT INTO inscriptions (player_id, category_id, status) VALUES (?, ?, ?)',
                            [newPlayerId, category_id, 'en_attente'], (inscriptionError) => {
                                if (inscriptionError) return res.status(500).json({ message: 'Erreur d\'inscription.' });
                                res.status(201).json({ message: 'Profil joueur et inscription créés !', playerId: newPlayerId });
                            });
                    });
            }
        });
    }
});

// 6. Obtenir le roster de l'entraîneur connecté
app.get('/api/coach/roster', requireRoles('coach'), (req, res) => {
    const userId = req.user.id;

    db.get('SELECT id FROM coaches WHERE user_id = ?', [userId], (err, coach) => {
        if (err || !coach) return res.status(404).json({ message: 'Entraîneur non trouvé.' });

        db.all(`
            SELECT p.firstname, p.lastname, p.birth_date, p.position, t.name AS team_name, u.email
            FROM players p
            JOIN teams t ON p.team_id = t.id
            JOIN users u ON p.user_id = u.id
            WHERE t.coach_id = ?
        `, [coach.id], (err, players) => {
            if (err) return res.status(500).json({ message: 'Erreur serveur.' });
            res.json(players);
        });
    });
});

// --- API D'ADMINISTRATION (PROTÉGÉES PAR MIDDLEWARE isAdmin) ---

// 1. Obtenir tous les joueurs et inscriptions
app.get('/api/admin/players', isAdmin, (req, res) => {
    const query = `
        SELECT p.id AS player_id, p.firstname, p.lastname, p.birth_date, p.position,
               u.email, u.fullname,
               i.id AS inscription_id, i.status AS inscription_status, i.registration_date,
               c.name AS category_name, c.id AS category_id,
               t.name AS team_name, t.id AS team_id
        FROM players p
        JOIN users u ON p.user_id = u.id
        LEFT JOIN inscriptions i ON p.id = i.player_id
        LEFT JOIN categories c ON p.category_id = c.id
        LEFT JOIN teams t ON p.team_id = t.id
        ORDER BY i.registration_date DESC
    `;
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ message: err.message });
        res.json(rows);
    });
});

app.get('/api/admin/payments', isAdmin, (req, res) => {
    db.all(`SELECT mp.id, mp.period_month, mp.amount_gnf, mp.method, mp.reference,
                   mp.status, mp.receipt_number, mp.review_note, mp.created_at, mp.paid_at,
                   p.firstname, p.lastname, u.email
            FROM membership_payments mp
            JOIN players p ON p.id = mp.player_id
            JOIN users u ON u.id = p.user_id
            ORDER BY CASE mp.status WHEN 'pending' THEN 0 ELSE 1 END, mp.created_at DESC, mp.id DESC`,
    [], (error, payments) => {
        if (error) return res.status(500).json({ message: 'Impossible de charger les demandes de paiement.' });
        res.setHeader('Cache-Control', 'no-store');
        res.json(payments);
    });
});

app.put('/api/admin/payments/:id', isAdmin, (req, res) => {
    const paymentId = Number(req.params.id);
    const { status, review_note } = req.body;
    const normalizedNote = typeof review_note === 'string' ? review_note.trim() : '';

    if (!Number.isSafeInteger(paymentId) || paymentId < 1
        || !['paid', 'rejected'].includes(status)) {
        return res.status(400).json({ message: 'Décision de paiement invalide.' });
    }
    if (status === 'rejected' && !isSafeText(normalizedNote, 300)) {
        return res.status(400).json({ message: 'Indiquez le motif du refus (300 caractères maximum).' });
    }
    if (status === 'paid' && normalizedNote && !isSafeText(normalizedNote, 300)) {
        return res.status(400).json({ message: 'La note de vérification est invalide.' });
    }

    const receiptExpression = status === 'paid'
        ? "('AF-' || strftime('%Y', 'now') || '-' || printf('%06d', id))"
        : 'NULL';
    const paidAtExpression = status === 'paid' ? 'CURRENT_TIMESTAMP' : 'NULL';
    db.run(`UPDATE membership_payments
            SET status = ?,
                review_note = ?,
                receipt_number = ${receiptExpression},
                paid_at = ${paidAtExpression},
                verified_by = ?
            WHERE id = ? AND status = 'pending'`,
    [status, normalizedNote || null, req.user.id, paymentId], function(updateError) {
        if (updateError) return res.status(500).json({ message: 'Impossible de traiter cette demande.' });
        if (this.changes === 0) {
            return db.get('SELECT status FROM membership_payments WHERE id = ?', [paymentId], (lookupError, payment) => {
                if (lookupError) return res.status(500).json({ message: 'Impossible de vérifier le paiement.' });
                if (!payment) return res.status(404).json({ message: 'Demande de paiement introuvable.' });
                res.status(409).json({ message: 'Cette demande a déjà été traitée.' });
            });
        }

        db.get('SELECT receipt_number FROM membership_payments WHERE id = ?', [paymentId], (receiptError, row) => {
            if (receiptError) return res.status(500).json({ message: 'Décision enregistrée, mais impossible de charger le reçu.' });
            res.json({
                message: status === 'paid' ? 'Paiement confirmé et reçu créé.' : 'Demande refusée.',
                receipt_number: row.receipt_number
            });
        });
    });
});

// 2. Mettre à jour le statut d'une inscription
app.put('/api/admin/inscriptions/:id', isAdmin, (req, res) => {
    const inscriptionId = req.params.id;
    const { status } = req.body;
    if (!Number.isSafeInteger(Number(inscriptionId))
        || !['en_attente', 'approuvé', 'annulé'].includes(status)) {
        return res.status(400).json({ message: 'Statut d’inscription invalide.' });
    }

    db.run('UPDATE inscriptions SET status = ? WHERE id = ?', [status, inscriptionId], function(err) {
        if (err) return res.status(500).json({ message: 'Erreur lors de la modification.' });
        if (this.changes === 0) return res.status(404).json({ message: 'Inscription introuvable.' });
        res.json({ message: 'Statut de l\'inscription mis à jour !' });
    });
});

// 3. Assigner un joueur à une équipe
app.put('/api/admin/players/:id/team', isAdmin, (req, res) => {
    const playerId = req.params.id;
    const { team_id } = req.body;

    db.run('UPDATE players SET team_id = ? WHERE id = ?', [team_id === 'none' ? null : team_id, playerId], (err) => {
        if (err) return res.status(500).json({ message: 'Erreur d\'affectation.' });
        res.json({ message: 'Joueur affecté à l\'équipe avec succès !' });
    });
});

// 4. Obtenir les messages de contact
app.get('/api/admin/contacts', isAdmin, (req, res) => {
    db.all('SELECT * FROM contact_messages ORDER BY created_at DESC', [], (err, rows) => {
        if (err) return res.status(500).json({ message: err.message });
        res.json(rows);
    });
});

// 5. Mettre à jour le statut d'un message
app.put('/api/admin/contacts/:id', isAdmin, (req, res) => {
    const contactId = req.params.id;
    const { status } = req.body;

    db.run('UPDATE contact_messages SET status = ? WHERE id = ?', [status, contactId], (err) => {
        if (err) return res.status(500).json({ message: 'Erreur.' });
        res.json({ message: 'Message marqué comme traité.' });
    });
});

// 6. Obtenir tous les entraîneurs (pour formulaires)
app.get('/api/admin/coaches', isAdmin, (req, res) => {
    const query = `
        SELECT c.id AS coach_id, u.fullname, u.email, c.specialty, c.experience_years
        FROM coaches c
        JOIN users u ON c.user_id = u.id
    `;
    db.all(query, [], (err, rows) => {
        if (err) return res.status(500).json({ message: err.message });
        res.json(rows);
    });
});

// 7. Ajouter une équipe
app.post('/api/admin/teams', isAdmin, (req, res) => {
    const { name, category_id, coach_id } = req.body;
    db.run('INSERT INTO teams (name, category_id, coach_id) VALUES (?, ?, ?)',
        [name, category_id || null, coach_id || null], function(err) {
            if (err) return res.status(500).json({ message: 'Erreur lors de la création.' });
            res.status(201).json({ message: 'Équipe créée avec succès !', teamId: this.lastID });
        });
});

const coachMimeExtensions = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp'
};

const coachPhotoUpload = multer({
    storage: multer.diskStorage({
        destination: coachUploadDirectory,
        filename(req, file, callback) {
            callback(null, `${crypto.randomBytes(18).toString('hex')}${coachMimeExtensions[file.mimetype]}`);
        }
    }),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter(req, file, callback) {
        if (!coachMimeExtensions[file.mimetype]) {
            return callback(new Error('Formats acceptés : JPG, PNG ou WebP.'));
        }
        callback(null, true);
    }
});

function handleCoachPhotoUpload(req, res, next) {
    coachPhotoUpload.single('photo')(req, res, (error) => {
        if (!error) return next();
        if (req.file) removeCoachPhotoFile(req.file);
        const status = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
        const message = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
            ? 'La photo doit faire moins de 5 Mo.'
            : error.message;
        res.status(status).json({ message });
    });
}

function removeCoachPhotoFile(file) {
    if (!file) return;
    fs.unlink(file.path, (error) => {
        if (error && error.code !== 'ENOENT') {
            console.error('Impossible de nettoyer une photo d’entraîneur:', error.message);
        }
    });
}

function removeStoredCoachPhoto(photoUrl) {
    const prefix = '/uploads/coaches/';
    if (typeof photoUrl !== 'string' || !photoUrl.startsWith(prefix)) return;
    const filename = photoUrl.slice(prefix.length);
    if (!/^[a-f0-9]{36}\.(jpg|png|webp)$/.test(filename)) return;

    fs.unlink(path.join(coachUploadDirectory, filename), (error) => {
        if (error && error.code !== 'ENOENT') {
            console.error('Impossible de supprimer une ancienne photo d’entraîneur:', error.message);
        }
    });
}

app.post('/api/admin/teams/:id/coach-photo', isAdmin, handleCoachPhotoUpload, (req, res) => {
    const teamId = Number(req.params.id);
    const photo = req.file;
    if (!Number.isSafeInteger(teamId) || teamId < 1) {
        removeCoachPhotoFile(photo);
        return res.status(400).json({ message: 'Identifiant d’équipe invalide.' });
    }
    if (!photo || !hasValidMediaSignature(photo)) {
        removeCoachPhotoFile(photo);
        return res.status(400).json({ message: 'Ajoutez une image JPG, PNG ou WebP valide.' });
    }

    db.get('SELECT coach_photo_url FROM teams WHERE id = ?', [teamId], (findError, team) => {
        if (findError) {
            removeCoachPhotoFile(photo);
            return res.status(500).json({ message: 'Impossible de rechercher cette équipe.' });
        }
        if (!team) {
            removeCoachPhotoFile(photo);
            return res.status(404).json({ message: 'Équipe introuvable.' });
        }

        const photoUrl = `/uploads/coaches/${photo.filename}`;
        db.run('UPDATE teams SET coach_photo_url = ? WHERE id = ?', [photoUrl, teamId], (updateError) => {
            if (updateError) {
                removeCoachPhotoFile(photo);
                return res.status(500).json({ message: 'Impossible d’enregistrer la photo de l’entraîneur.' });
            }
            removeStoredCoachPhoto(team.coach_photo_url);
            res.json({ message: 'La photo de l’entraîneur a été mise à jour.', photo_url: photoUrl });
        });
    });
});

app.delete('/api/admin/teams/:id/coach-photo', isAdmin, (req, res) => {
    const teamId = Number(req.params.id);
    if (!Number.isSafeInteger(teamId) || teamId < 1) {
        return res.status(400).json({ message: 'Identifiant d’équipe invalide.' });
    }

    db.get('SELECT coach_photo_url FROM teams WHERE id = ?', [teamId], (findError, team) => {
        if (findError) return res.status(500).json({ message: 'Impossible de rechercher cette équipe.' });
        if (!team) return res.status(404).json({ message: 'Équipe introuvable.' });
        if (!team.coach_photo_url) return res.json({ message: 'Aucune photo n’est enregistrée pour cette équipe.' });

        db.run('UPDATE teams SET coach_photo_url = NULL WHERE id = ?', [teamId], (updateError) => {
            if (updateError) return res.status(500).json({ message: 'Impossible de retirer la photo de l’entraîneur.' });
            removeStoredCoachPhoto(team.coach_photo_url);
            res.json({ message: 'La photo de l’entraîneur a été retirée.' });
        });
    });
});

// 8. Ajouter un entraînement
app.post('/api/admin/trainings', isAdmin, (req, res) => {
    const { team_id, day_of_week, start_time, end_time, location } = req.body;
    const validDays = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
    const validLocations = ['Grand Stade Régional de Labé', 'Terrain de Tata', 'Terrain de Fadi'];
    if (!validDays.includes(day_of_week) || !validLocations.includes(location)
        || !Number.isSafeInteger(Number(team_id)) || !start_time || !end_time) {
        return res.status(400).json({ message: 'Vérifiez le jour, l’équipe, les horaires et le terrain.' });
    }

    db.run('INSERT INTO trainings (team_id, day_of_week, start_time, end_time, location) VALUES (?, ?, ?, ?, ?)',
        [team_id, day_of_week, start_time, end_time, location], function(err) {
            if (err) return res.status(500).json({ message: 'Erreur lors de l\'ajout du créneau.' });
            const trainingId = this.lastID;
            db.run(`INSERT INTO training_day_settings (day_of_week, is_active) VALUES (?, 1)
                    ON CONFLICT(day_of_week) DO UPDATE SET is_active = 1`, [day_of_week], (settingsError) => {
                if (settingsError) {
                    console.error('Créneau ajouté, mais impossible d’activer le jour du calendrier:', settingsError.message);
                    return res.status(500).json({ message: 'Le créneau a été ajouté, mais le jour n’a pas pu être activé.' });
                }
                res.status(201).json({ message: 'Créneau d’entraînement ajouté !', trainingId });
            });
        });
});

app.use((error, req, res, next) => {
    if (error && error.message === 'Origine non autorisée.') {
        return res.status(403).json({ message: 'Origine non autorisée.' });
    }
    if (error instanceof multer.MulterError || error?.type === 'entity.too.large') {
        return res.status(error?.type === 'entity.too.large' ? 413 : 400)
            .json({ message: 'La taille ou le format des données envoyées est invalide.' });
    }
    console.error('Erreur HTTP non gérée:', error?.message || error);
    res.status(500).json({ message: 'Erreur serveur.' });
});

// Démarrage du serveur
if (require.main === module) {
    databaseReady.then(() => {
        app.listen(PORT, () => {
            console.log(`Serveur démarré sur http://localhost:${PORT}`);
        });
    }).catch((error) => {
        console.error('Le serveur ne peut pas démarrer sans une base de données initialisée:', error.message);
        db.close(() => {
            process.exitCode = 1;
        });
    });
}

async function closeDatabase() {
    await stopBackupScheduler();
    return new Promise((resolve, reject) => {
        db.close((error) => error ? reject(error) : resolve());
    });
}

module.exports = { app, db, databaseReady, closeDatabase };
