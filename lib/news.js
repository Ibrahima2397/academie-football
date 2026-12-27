const VALID_NEWS_CATEGORIES = new Set(['Club', 'Matchs', 'Formation', 'Détection', 'Événement']);
const VALID_NEWS_STATUSES = new Set(['brouillon', 'publie', 'archive']);
const VALID_MATCH_STATUSES = new Set(['programme', 'termine', 'reporte']);

function cleanSingleLine(value, maxLength) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLength || /[\u0000-\u001F\u007F<>]/.test(trimmed)) return '';
    return trimmed;
}

function cleanMultiline(value, maxLength) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (trimmed.length > maxLength || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/.test(trimmed)) return null;
    return trimmed;
}

function isValidIsoDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function isSafeMediaUrl(value) {
    if (!value) return true;
    const trimmed = String(value).trim();
    if (trimmed.length > 500) return false;
    if (/^\/(images|uploads\/news)\/[A-Za-z0-9/_-]+\.(svg|png|jpg|jpeg|webp)$/i.test(trimmed)) {
        return !trimmed.includes('..');
    }
    try {
        const parsed = new URL(trimmed);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

function parseOptionalScore(value) {
    if (value === undefined || value === null || value === '') return null;
    const num = Number(value);
    if (!Number.isSafeInteger(num) || num < 0 || num > 99) return undefined;
    return num;
}

function presentNewsRow(row, includeAdmin = false) {
    const status = VALID_NEWS_STATUSES.has(row.status)
        ? row.status
        : (row.is_published === 1 ? 'publie' : 'brouillon');
    const article = {
        id: row.id,
        title: row.title,
        category: row.category,
        summary: row.summary,
        content: row.content,
        image_url: row.image_url || '',
        author_name: row.author_name || 'Rédaction Académie FADY',
        is_featured: row.is_featured === 1,
        published_at: row.published_at,
        created_at: row.created_at,
        updated_at: row.updated_at
    };
    if (includeAdmin) {
        article.status = status;
        article.is_published = status === 'publie';
        article.archived_at = row.archived_at || null;
    }
    return article;
}

function registerNewsAndMatchRoutes(app, { db, isAdmin }) {
    // Public news listing with search (?q=) and category filter (published only, featured first)
    app.get('/api/news', (req, res) => {
        const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim() : '';
        const parsedLimit = Number.parseInt(req.query.limit, 10);
        const limit = Number.isSafeInteger(parsedLimit) && parsedLimit > 0 && parsedLimit <= 50 ? parsedLimit : 50;

        const clauses = ["status = 'publie'"];
        const params = [];

        if (rawCategory && rawCategory !== 'all' && VALID_NEWS_CATEGORIES.has(rawCategory)) {
            clauses.push('category = ?');
            params.push(rawCategory);
        }
        if (rawQuery) {
            const like = `%${rawQuery.slice(0, 100)}%`;
            clauses.push('(title LIKE ? OR summary LIKE ? OR content LIKE ? OR category LIKE ? OR author_name LIKE ?)');
            params.push(like, like, like, like, like);
        }

        params.push(limit);
        db.all(
            `SELECT id, title, category, summary, content, image_url, author_name, is_featured, published_at, status, is_published, created_at, updated_at
             FROM news_articles
             WHERE ${clauses.join(' AND ')}
             ORDER BY is_featured DESC, published_at DESC, id DESC
             LIMIT ?`,
            params,
            (err, rows) => {
                if (err) return res.status(500).json({ message: 'Impossible de charger les actualités.' });
                res.json(rows.map((row) => presentNewsRow(row, false)));
            }
        );
    });

    app.get('/api/admin/news', isAdmin, (req, res) => {
        const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
        const clauses = [];
        const params = [];
        if (statusFilter && statusFilter !== 'all' && VALID_NEWS_STATUSES.has(statusFilter)) {
            clauses.push('status = ?');
            params.push(statusFilter);
        }
        const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
        db.all(
            `SELECT id, title, category, summary, content, image_url, author_name, is_featured, published_at, status, is_published, archived_at, created_at, updated_at
             FROM news_articles
             ${whereSql}
             ORDER BY is_featured DESC, published_at DESC, id DESC`,
            params,
            (err, rows) => {
                if (err) return res.status(500).json({ message: 'Impossible de charger les actualités.' });
                res.json(rows.map((row) => presentNewsRow(row, true)));
            }
        );
    });

    app.post('/api/admin/news', isAdmin, (req, res) => {
        const title = cleanSingleLine(req.body?.title, 160);
        const category = VALID_NEWS_CATEGORIES.has(req.body?.category) ? req.body.category : 'Club';
        const summary = cleanMultiline(req.body?.summary || '', 320);
        const content = cleanMultiline(req.body?.content || '', 5000);
        const imageUrl = typeof req.body?.image_url === 'string' ? req.body.image_url.trim() : '';
        const authorName = cleanSingleLine(req.body?.author_name || 'Rédaction Académie FADY', 80) || 'Rédaction Académie FADY';
        const isFeatured = req.body?.is_featured === true ? 1 : 0;
        const publishedAt = isValidIsoDate(req.body?.published_at)
            ? req.body.published_at.trim()
            : new Date().toISOString().slice(0, 10);

        let status = 'publie';
        if (VALID_NEWS_STATUSES.has(req.body?.status)) {
            status = req.body.status;
        } else if (req.body?.is_published === false) {
            status = 'brouillon';
        }
        const isPublished = status === 'publie' ? 1 : 0;
        const archivedAt = status === 'archive' ? new Date().toISOString() : null;

        if (!title || title.length < 3) {
            return res.status(400).json({ message: 'Indiquez un titre d’actualité valide (3 caractères min.).' });
        }
        if (summary === null || !summary) {
            return res.status(400).json({ message: 'Indiquez un résumé court valide.' });
        }
        if (content === null || !content) {
            return res.status(400).json({ message: 'Indiquez le contenu de l’article.' });
        }
        if (!isSafeMediaUrl(imageUrl)) {
            return res.status(400).json({ message: 'L’URL de l’image est invalide.' });
        }

        db.run(
            `INSERT INTO news_articles (title, category, summary, content, image_url, author_name, is_featured, published_at, status, is_published, archived_at, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [title, category, summary, content, imageUrl, authorName, isFeatured, publishedAt, status, isPublished, archivedAt, req.user.id],
            function(err) {
                if (err) return res.status(500).json({ message: 'Impossible de publier cette actualité.' });
                const label = status === 'publie' ? 'Actualité publiée.' : status === 'archive' ? 'Actualité archivée.' : 'Brouillon enregistré.';
                res.status(201).json({ message: label, id: this.lastID, status });
            }
        );
    });

    app.put('/api/admin/news/:id', isAdmin, (req, res) => {
        const newsId = Number(req.params.id);
        if (!Number.isSafeInteger(newsId) || newsId < 1) {
            return res.status(400).json({ message: 'Identifiant d’actualité invalide.' });
        }

        const updates = [];
        const params = [];

        if (Object.prototype.hasOwnProperty.call(req.body, 'title')) {
            const title = cleanSingleLine(req.body.title, 160);
            if (!title || title.length < 3) return res.status(400).json({ message: 'Titre invalide.' });
            updates.push('title = ?');
            params.push(title);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'category')) {
            if (!VALID_NEWS_CATEGORIES.has(req.body.category)) return res.status(400).json({ message: 'Catégorie invalide.' });
            updates.push('category = ?');
            params.push(req.body.category);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'author_name')) {
            const authorName = cleanSingleLine(req.body.author_name || 'Rédaction Académie FADY', 80) || 'Rédaction Académie FADY';
            updates.push('author_name = ?');
            params.push(authorName);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'is_featured')) {
            if (typeof req.body.is_featured !== 'boolean') return res.status(400).json({ message: 'Indicateur À la une invalide.' });
            updates.push('is_featured = ?');
            params.push(req.body.is_featured ? 1 : 0);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'summary')) {
            const summary = cleanMultiline(req.body.summary || '', 320);
            if (summary === null || !summary) return res.status(400).json({ message: 'Résumé invalide.' });
            updates.push('summary = ?');
            params.push(summary);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'content')) {
            const content = cleanMultiline(req.body.content || '', 5000);
            if (content === null || !content) return res.status(400).json({ message: 'Contenu invalide.' });
            updates.push('content = ?');
            params.push(content);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'image_url')) {
            const imageUrl = typeof req.body.image_url === 'string' ? req.body.image_url.trim() : '';
            if (!isSafeMediaUrl(imageUrl)) return res.status(400).json({ message: 'URL d’image invalide.' });
            updates.push('image_url = ?');
            params.push(imageUrl);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'published_at')) {
            if (!isValidIsoDate(req.body.published_at)) return res.status(400).json({ message: 'Date invalide (AAAA-MM-JJ).' });
            updates.push('published_at = ?');
            params.push(req.body.published_at.trim());
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'status')) {
            if (!VALID_NEWS_STATUSES.has(req.body.status)) {
                return res.status(400).json({ message: 'Statut éditorial invalide (brouillon, publie ou archive).' });
            }
            updates.push('status = ?', 'is_published = ?', 'archived_at = ?');
            params.push(
                req.body.status,
                req.body.status === 'publie' ? 1 : 0,
                req.body.status === 'archive' ? new Date().toISOString() : null
            );
        } else if (Object.prototype.hasOwnProperty.call(req.body, 'is_published')) {
            if (typeof req.body.is_published !== 'boolean') return res.status(400).json({ message: 'État de publication invalide.' });
            updates.push('is_published = ?', 'status = ?', 'archived_at = NULL');
            params.push(req.body.is_published ? 1 : 0, req.body.is_published ? 'publie' : 'brouillon');
        }

        if (updates.length === 0) {
            return res.status(400).json({ message: 'Aucune modification à enregistrer.' });
        }
        updates.push('updated_at = CURRENT_TIMESTAMP');
        params.push(newsId);

        db.run(`UPDATE news_articles SET ${updates.join(', ')} WHERE id = ?`, params, function(err) {
            if (err) return res.status(500).json({ message: 'Impossible de mettre à jour cette actualité.' });
            if (this.changes === 0) return res.status(404).json({ message: 'Actualité introuvable.' });
            const msg = req.body.status === 'archive'
                ? 'Actualité archivée.'
                : req.body.status === 'publie'
                    ? 'Actualité publiée sur le site.'
                    : 'Actualité mise à jour.';
            res.json({ message: msg });
        });
    });

    app.post('/api/admin/news/:id/archive', isAdmin, (req, res) => {
        const newsId = Number(req.params.id);
        if (!Number.isSafeInteger(newsId) || newsId < 1) {
            return res.status(400).json({ message: 'Identifiant d’actualité invalide.' });
        }
        db.run(
            "UPDATE news_articles SET status = 'archive', is_published = 0, is_featured = 0, archived_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            [newsId],
            function(err) {
                if (err) return res.status(500).json({ message: 'Impossible d’archiver cette actualité.' });
                if (this.changes === 0) return res.status(404).json({ message: 'Actualité introuvable.' });
                res.json({ message: 'Actualité archivée (masquée du site public).' });
            }
        );
    });

    app.delete('/api/admin/news/:id', isAdmin, (req, res) => {
        const newsId = Number(req.params.id);
        if (!Number.isSafeInteger(newsId) || newsId < 1) {
            return res.status(400).json({ message: 'Identifiant d’actualité invalide.' });
        }
        db.run('DELETE FROM news_articles WHERE id = ?', [newsId], function(err) {
            if (err) return res.status(500).json({ message: 'Impossible de supprimer cette actualité.' });
            if (this.changes === 0) return res.status(404).json({ message: 'Actualité introuvable.' });
            res.json({ message: 'Actualité supprimée.' });
        });
    });

    // Public match calendar
    app.get('/api/matches', (req, res) => {
        db.all(
            `SELECT id, team_name, opponent, competition, match_date, location, score_home, score_away, status, notes
             FROM match_events
             ORDER BY match_date DESC, id DESC`,
            [],
            (err, rows) => {
                if (err) return res.status(500).json({ message: 'Impossible de charger le calendrier des matchs.' });
                res.json(rows);
            }
        );
    });

    app.post('/api/admin/matches', isAdmin, (req, res) => {
        const teamName = cleanSingleLine(req.body?.team_name, 80);
        const opponent = cleanSingleLine(req.body?.opponent, 100);
        const competition = cleanSingleLine(req.body?.competition || 'Match amical', 100);
        const matchDate = cleanSingleLine(req.body?.match_date, 40);
        const location = cleanSingleLine(req.body?.location, 140);
        const status = VALID_MATCH_STATUSES.has(req.body?.status) ? req.body.status : 'programme';
        const scoreHome = parseOptionalScore(req.body?.score_home);
        const scoreAway = parseOptionalScore(req.body?.score_away);
        const notes = cleanMultiline(req.body?.notes || '', 300);

        if (!teamName || !opponent || !matchDate || !location) {
            return res.status(400).json({ message: 'Renseignez l’équipe, l’adversaire, la date et le lieu.' });
        }
        if (scoreHome === undefined || scoreAway === undefined || notes === null) {
            return res.status(400).json({ message: 'Score ou notes invalides.' });
        }

        db.run(
            `INSERT INTO match_events (team_name, opponent, competition, match_date, location, score_home, score_away, status, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [teamName, opponent, competition || 'Match amical', matchDate, location, scoreHome, scoreAway, status, notes],
            function(err) {
                if (err) return res.status(500).json({ message: 'Impossible d’ajouter ce match.' });
                res.status(201).json({ message: 'Match ajouté au calendrier.', id: this.lastID });
            }
        );
    });

    app.put('/api/admin/matches/:id', isAdmin, (req, res) => {
        const matchId = Number(req.params.id);
        if (!Number.isSafeInteger(matchId) || matchId < 1) {
            return res.status(400).json({ message: 'Identifiant de match invalide.' });
        }

        const updates = [];
        const params = [];
        if (Object.prototype.hasOwnProperty.call(req.body, 'team_name')) {
            const val = cleanSingleLine(req.body.team_name, 80);
            if (!val) return res.status(400).json({ message: 'Équipe invalide.' });
            updates.push('team_name = ?');
            params.push(val);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'opponent')) {
            const val = cleanSingleLine(req.body.opponent, 100);
            if (!val) return res.status(400).json({ message: 'Adversaire invalide.' });
            updates.push('opponent = ?');
            params.push(val);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'competition')) {
            const val = cleanSingleLine(req.body.competition || 'Match amical', 100);
            if (!val) return res.status(400).json({ message: 'Compétition invalide.' });
            updates.push('competition = ?');
            params.push(val);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'match_date')) {
            const val = cleanSingleLine(req.body.match_date, 40);
            if (!val) return res.status(400).json({ message: 'Date invalide.' });
            updates.push('match_date = ?');
            params.push(val);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'location')) {
            const val = cleanSingleLine(req.body.location, 140);
            if (!val) return res.status(400).json({ message: 'Lieu invalide.' });
            updates.push('location = ?');
            params.push(val);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'status')) {
            if (!VALID_MATCH_STATUSES.has(req.body.status)) return res.status(400).json({ message: 'Statut de match invalide.' });
            updates.push('status = ?');
            params.push(req.body.status);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'score_home')) {
            const val = parseOptionalScore(req.body.score_home);
            if (val === undefined) return res.status(400).json({ message: 'Score domicile invalide.' });
            updates.push('score_home = ?');
            params.push(val);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'score_away')) {
            const val = parseOptionalScore(req.body.score_away);
            if (val === undefined) return res.status(400).json({ message: 'Score visiteur invalide.' });
            updates.push('score_away = ?');
            params.push(val);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'notes')) {
            const val = cleanMultiline(req.body.notes || '', 300);
            if (val === null) return res.status(400).json({ message: 'Notes invalides.' });
            updates.push('notes = ?');
            params.push(val);
        }

        if (updates.length === 0) {
            return res.status(400).json({ message: 'Aucune modification à enregistrer.' });
        }
        updates.push('updated_at = CURRENT_TIMESTAMP');
        params.push(matchId);

        db.run(`UPDATE match_events SET ${updates.join(', ')} WHERE id = ?`, params, function(err) {
            if (err) return res.status(500).json({ message: 'Impossible de mettre à jour ce match.' });
            if (this.changes === 0) return res.status(404).json({ message: 'Match introuvable.' });
            res.json({ message: 'Match mis à jour.' });
        });
    });

    app.delete('/api/admin/matches/:id', isAdmin, (req, res) => {
        const matchId = Number(req.params.id);
        if (!Number.isSafeInteger(matchId) || matchId < 1) {
            return res.status(400).json({ message: 'Identifiant de match invalide.' });
        }
        db.run('DELETE FROM match_events WHERE id = ?', [matchId], function(err) {
            if (err) return res.status(500).json({ message: 'Impossible de supprimer ce match.' });
            if (this.changes === 0) return res.status(404).json({ message: 'Match introuvable.' });
            res.json({ message: 'Match supprimé du calendrier.' });
        });
    });
}

module.exports = { registerNewsAndMatchRoutes };
