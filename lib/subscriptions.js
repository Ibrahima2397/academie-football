const crypto = require('crypto');
const { normalizeEmail, isValidEmail } = require('./security');

const ALL_TOPICS = ['club', 'matchs', 'detections', 'boutique'];
const VALID_TOPIC_SET = new Set(ALL_TOPICS);
const VALID_NOTIF_TOPICS = new Set(['all', ...ALL_TOPICS]);

const TOPIC_LABELS = {
    all: 'Tous les abonnés',
    club: 'Actualités du club',
    matchs: 'Matchs & résultats',
    detections: 'Détections & inscriptions',
    boutique: 'Boutique & offres'
};

function cleanText(value, maxLength) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (trimmed.length > maxLength || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/.test(trimmed)) return null;
    return trimmed;
}

function normalizeTopics(input) {
    if (!Array.isArray(input)) return [];
    return [...new Set(input.map((t) => String(t || '').trim().toLowerCase()).filter((t) => VALID_TOPIC_SET.has(t)))];
}

function parseStoredTopics(raw) {
    try {
        const parsed = JSON.parse(raw || '[]');
        return normalizeTopics(parsed);
    } catch {
        return [];
    }
}

function isSafeLink(value) {
    if (!value) return true;
    const trimmed = String(value).trim();
    if (trimmed.length > 300) return false;
    if (/^\/[A-Za-z0-9/_.#?=&-]+$/.test(trimmed) && !trimmed.includes('..')) return true;
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

function csvCell(value) {
    const str = String(value ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${neutralized.replace(/"/g, '""')}"`;
}

function registerSubscriptionRoutes(app, { db, isAdmin, publicWriteLimiter }) {
    // 1. Inscription / mise à jour d'un abonnement (consentement explicite requis)
    app.post('/api/subscriptions', publicWriteLimiter, (req, res) => {
        const email = normalizeEmail(req.body?.email);
        const fullname = cleanText(req.body?.fullname || '', 100);
        const topics = normalizeTopics(req.body?.topics);
        const consent = req.body?.consent === true;
        const sourcePage = cleanText(req.body?.source_page || 'site', 60) || 'site';

        if (!isValidEmail(email)) {
            return res.status(400).json({ message: 'Veuillez saisir une adresse email valide.' });
        }
        if (fullname === null) {
            return res.status(400).json({ message: 'Le nom contient des caractères non autorisés.' });
        }
        if (!consent) {
            return res.status(400).json({ message: 'Veuillez confirmer votre consentement pour recevoir nos actualités et alertes.' });
        }
        if (topics.length === 0) {
            return res.status(400).json({ message: 'Sélectionnez au moins une thématique de notification.' });
        }

        const topicsJson = JSON.stringify(topics);
        db.get('SELECT id, unsubscribe_token, status FROM newsletter_subscribers WHERE email = ?', [email], (findErr, existing) => {
            if (findErr) return res.status(500).json({ message: 'Impossible de traiter votre abonnement.' });

            if (existing) {
                db.run(
                    `UPDATE newsletter_subscribers
                     SET fullname = CASE WHEN ? != '' THEN ? ELSE fullname END,
                         topics = ?,
                         status = 'active',
                         consent_given = 1,
                         consent_at = CURRENT_TIMESTAMP,
                         unsubscribed_at = NULL,
                         source_page = ?,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE id = ?`,
                    [fullname, fullname, topicsJson, sourcePage, existing.id],
                    (updateErr) => {
                        if (updateErr) return res.status(500).json({ message: 'Impossible de mettre à jour votre abonnement.' });
                        res.json({
                            message: existing.status === 'active'
                                ? 'Vos préférences d’abonnement ont bien été mises à jour.'
                                : 'Bon retour ! Votre abonnement est de nouveau actif.',
                            status: 'active',
                            topics,
                            unsubscribe_token: existing.unsubscribe_token
                        });
                    }
                );
                return;
            }

            const token = crypto.randomBytes(24).toString('hex');
            db.run(
                `INSERT INTO newsletter_subscribers (email, fullname, topics, status, consent_given, unsubscribe_token, source_page)
                 VALUES (?, ?, ?, 'active', 1, ?, ?)`,
                [email, fullname, topicsJson, token, sourcePage],
                (insertErr) => {
                    if (insertErr) return res.status(500).json({ message: 'Impossible d’enregistrer votre abonnement.' });
                    res.status(201).json({
                        message: 'Inscription confirmée ! Vous recevrez les alertes correspondant à vos thématiques.',
                        status: 'active',
                        topics,
                        unsubscribe_token: token
                    });
                }
            );
        });
    });

    // 2. Consulter ses préférences par jeton sécurisé
    app.get('/api/subscriptions/manage', publicWriteLimiter, (req, res) => {
        const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
        if (!/^[a-f0-9]{48}$/.test(token)) {
            return res.status(400).json({ message: 'Lien de gestion d’abonnement invalide.' });
        }
        db.get(
            'SELECT email, fullname, topics, status, consent_at, unsubscribed_at FROM newsletter_subscribers WHERE unsubscribe_token = ?',
            [token],
            (err, row) => {
                if (err) return res.status(500).json({ message: 'Impossible de charger votre abonnement.' });
                if (!row) return res.status(404).json({ message: 'Aucun abonnement trouvé pour ce lien.' });
                res.json({
                    email: row.email,
                    fullname: row.fullname || '',
                    topics: parseStoredTopics(row.topics),
                    status: row.status,
                    consent_at: row.consent_at,
                    unsubscribed_at: row.unsubscribed_at
                });
            }
        );
    });

    // 3. Mettre à jour ses préférences par jeton
    app.put('/api/subscriptions/manage', publicWriteLimiter, (req, res) => {
        const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
        const topics = normalizeTopics(req.body?.topics);
        const fullname = cleanText(req.body?.fullname || '', 100);
        if (!/^[a-f0-9]{48}$/.test(token)) {
            return res.status(400).json({ message: 'Jeton d’abonnement invalide.' });
        }
        if (fullname === null) {
            return res.status(400).json({ message: 'Nom invalide.' });
        }
        if (topics.length === 0) {
            return res.status(400).json({ message: 'Sélectionnez au moins une thématique, ou cliquez sur Se désabonner.' });
        }
        db.run(
            `UPDATE newsletter_subscribers
             SET fullname = ?, topics = ?, status = 'active', unsubscribed_at = NULL, updated_at = CURRENT_TIMESTAMP
             WHERE unsubscribe_token = ?`,
            [fullname, JSON.stringify(topics), token],
            function(err) {
                if (err) return res.status(500).json({ message: 'Impossible de mettre à jour vos préférences.' });
                if (this.changes === 0) return res.status(404).json({ message: 'Abonnement introuvable.' });
                res.json({ message: 'Vos préférences de notification ont été enregistrées.', status: 'active', topics });
            }
        );
    });

    // 4. Désabonnement immédiat (par jeton OU par adresse email)
    app.post('/api/subscriptions/unsubscribe', publicWriteLimiter, (req, res) => {
        const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
        const email = normalizeEmail(req.body?.email);

        if (token && /^[a-f0-9]{48}$/.test(token)) {
            db.run(
                `UPDATE newsletter_subscribers
                 SET status = 'unsubscribed', unsubscribed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                 WHERE unsubscribe_token = ?`,
                [token],
                function(err) {
                    if (err) return res.status(500).json({ message: 'Impossible d’effectuer le désabonnement.' });
                    if (this.changes === 0) return res.status(404).json({ message: 'Abonnement introuvable.' });
                    res.json({ message: 'Vous êtes désormais désabonné(e) des notifications de l’Académie FADY Football.', status: 'unsubscribed' });
                }
            );
            return;
        }

        if (!isValidEmail(email)) {
            return res.status(400).json({ message: 'Indiquez l’adresse email à désabonner.' });
        }

        db.run(
            `UPDATE newsletter_subscribers
             SET status = 'unsubscribed', unsubscribed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
             WHERE email = ?`,
            [email],
            (err) => {
                if (err) return res.status(500).json({ message: 'Impossible d’effectuer le désabonnement.' });
                // Réponse neutre pour ne pas divulguer si un email est inscrit ou non
                res.json({
                    message: 'Si cette adresse était abonnée, elle a été désabonnée immédiatement.',
                    status: 'unsubscribed'
                });
            }
        );
    });

    // 5. Flux public des notifications du club (cloche navbar)
    app.get('/api/notifications', (req, res) => {
        const parsedLimit = Number.parseInt(req.query.limit, 10);
        const limit = Number.isSafeInteger(parsedLimit) && parsedLimit > 0 && parsedLimit <= 30 ? parsedLimit : 12;

        db.all(
            `SELECT id, title, message, topic, link_url, created_at
             FROM club_notifications
             WHERE is_active = 1
             ORDER BY created_at DESC, id DESC
             LIMIT ?`,
            [limit],
            (err, rows) => {
                if (err) return res.status(500).json({ message: 'Impossible de charger les notifications.' });
                res.json(rows.map((row) => ({
                    ...row,
                    topic_label: TOPIC_LABELS[row.topic] || row.topic
                })));
            }
        );
    });

    // 6. Administration — liste des abonnés et KPIs
    app.get('/api/admin/subscribers', isAdmin, (req, res) => {
        db.all(
            `SELECT id, email, fullname, topics, status, consent_at, unsubscribed_at, source_page, created_at
             FROM newsletter_subscribers
             ORDER BY created_at DESC, id DESC`,
            [],
            (err, rows) => {
                if (err) return res.status(500).json({ message: 'Impossible de charger les abonnés.' });
                const topicCounts = { club: 0, matchs: 0, detections: 0, boutique: 0 };
                let activeCount = 0;
                let unsubscribedCount = 0;

                const subscribers = rows.map((row) => {
                    const topics = parseStoredTopics(row.topics);
                    if (row.status === 'active') {
                        activeCount += 1;
                        topics.forEach((t) => {
                            if (topicCounts[t] !== undefined) topicCounts[t] += 1;
                        });
                    } else {
                        unsubscribedCount += 1;
                    }
                    return {
                        id: row.id,
                        email: row.email,
                        fullname: row.fullname || '',
                        topics,
                        status: row.status,
                        consent_at: row.consent_at,
                        unsubscribed_at: row.unsubscribed_at,
                        source_page: row.source_page || 'site',
                        created_at: row.created_at
                    };
                });

                db.get('SELECT COUNT(*) AS count FROM club_notifications WHERE is_active = 1', [], (notifErr, notifRow) => {
                    res.json({
                        summary: {
                            total: subscribers.length,
                            active: activeCount,
                            unsubscribed: unsubscribedCount,
                            notifications_sent: notifErr ? 0 : (notifRow?.count || 0),
                            topics: topicCounts
                        },
                        subscribers
                    });
                });
            }
        );
    });

    // 7. Administration — Export CSV des abonnés actifs
    app.get('/api/admin/subscribers/export.csv', isAdmin, (req, res) => {
        db.all(
            `SELECT email, fullname, topics, status, consent_at, source_page
             FROM newsletter_subscribers
             WHERE status = 'active'
             ORDER BY created_at DESC`,
            [],
            (err, rows) => {
                if (err) return res.status(500).json({ message: 'Impossible d’exporter la liste.' });
                const lines = [
                    ['Email', 'Nom', 'Thématiques', 'Statut', 'Date consentement', 'Origine'].map(csvCell).join(',')
                ];
                rows.forEach((row) => {
                    lines.push([
                        row.email,
                        row.fullname || '',
                        parseStoredTopics(row.topics).join(' | '),
                        row.status,
                        row.consent_at || '',
                        row.source_page || 'site'
                    ].map(csvCell).join(','));
                });
                res.setHeader('Content-Type', 'text/csv; charset=utf-8');
                res.setHeader('Content-Disposition', 'attachment; filename="abonnes-academie-fady.csv"');
                res.send(`\uFEFF${lines.join('\r\n')}`);
            }
        );
    });

    // 8. Administration — supprimer un abonné
    app.delete('/api/admin/subscribers/:id', isAdmin, (req, res) => {
        const subscriberId = Number(req.params.id);
        if (!Number.isSafeInteger(subscriberId) || subscriberId < 1) {
            return res.status(400).json({ message: 'Identifiant d’abonné invalide.' });
        }
        db.run('DELETE FROM newsletter_subscribers WHERE id = ?', [subscriberId], function(err) {
            if (err) return res.status(500).json({ message: 'Impossible de supprimer cet abonné.' });
            if (this.changes === 0) return res.status(404).json({ message: 'Abonné introuvable.' });
            res.json({ message: 'Abonné supprimé définitivement.' });
        });
    });

    // 9. Administration — historique des notifications
    app.get('/api/admin/notifications', isAdmin, (req, res) => {
        db.all(
            `SELECT id, title, message, topic, link_url, recipient_count, is_active, created_at
             FROM club_notifications
             ORDER BY created_at DESC, id DESC`,
            [],
            (err, rows) => {
                if (err) return res.status(500).json({ message: 'Impossible de charger les notifications.' });
                res.json(rows.map((row) => ({
                    ...row,
                    is_active: row.is_active === 1,
                    topic_label: TOPIC_LABELS[row.topic] || row.topic
                })));
            }
        );
    });

    // 10. Administration — publier et diffuser une notification
    app.post('/api/admin/notifications', isAdmin, (req, res) => {
        const title = cleanText(req.body?.title || '', 120);
        const message = cleanText(req.body?.message || '', 500);
        const topic = VALID_NOTIF_TOPICS.has(req.body?.topic) ? req.body.topic : 'club';
        const linkUrl = typeof req.body?.link_url === 'string' ? req.body.link_url.trim() : '';

        if (!title || title.length < 3) {
            return res.status(400).json({ message: 'Indiquez un titre d’alerte valide (3 caractères min.).' });
        }
        if (!message || message.length < 5) {
            return res.status(400).json({ message: 'Indiquez un message clair pour les abonnés.' });
        }
        if (!isSafeLink(linkUrl)) {
            return res.status(400).json({ message: 'Le lien associé est invalide.' });
        }

        db.all("SELECT topics FROM newsletter_subscribers WHERE status = 'active'", [], (countErr, rows) => {
            if (countErr) return res.status(500).json({ message: 'Impossible de calculer les destinataires.' });
            const recipientCount = topic === 'all'
                ? rows.length
                : rows.filter((row) => parseStoredTopics(row.topics).includes(topic)).length;

            db.run(
                `INSERT INTO club_notifications (title, message, topic, link_url, recipient_count, created_by)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [title, message, topic, linkUrl, recipientCount, req.user.id],
                function(insertErr) {
                    if (insertErr) return res.status(500).json({ message: 'Impossible de publier cette notification.' });
                    res.status(201).json({
                        message: `Notification publiée dans la cloche du site (${recipientCount} abonné${recipientCount > 1 ? 's' : ''} ciblé${recipientCount > 1 ? 's' : ''}).`,
                        id: this.lastID,
                        recipient_count: recipientCount
                    });
                }
            );
        });
    });

    // 11. Administration — supprimer une notification
    app.delete('/api/admin/notifications/:id', isAdmin, (req, res) => {
        const notifId = Number(req.params.id);
        if (!Number.isSafeInteger(notifId) || notifId < 1) {
            return res.status(400).json({ message: 'Identifiant de notification invalide.' });
        }
        db.run('DELETE FROM club_notifications WHERE id = ?', [notifId], function(err) {
            if (err) return res.status(500).json({ message: 'Impossible de supprimer cette notification.' });
            if (this.changes === 0) return res.status(404).json({ message: 'Notification introuvable.' });
            res.json({ message: 'Notification supprimée.' });
        });
    });
}

module.exports = { registerSubscriptionRoutes, ALL_TOPICS, TOPIC_LABELS };
