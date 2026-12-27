(function() {
    'use strict';

    const STATUS_LABELS = {
        brouillon: 'Brouillon',
        publie: 'Publié',
        archive: 'Archivé'
    };

    const MATCH_STATUS_LABELS = {
        programme: 'Programmé',
        termine: 'Terminé',
        reporte: 'Reporté'
    };

    const state = {
        articles: [],
        matches: [],
        editingArticleId: null,
        editingMatchId: null,
        activeStatusFilter: 'all',
        localImageDataUrl: ''
    };

    function notify(msg, type = 'info') {
        if (typeof showAlert === 'function') showAlert(msg, type);
    }

    function formatDisplayDate(isoDate) {
        if (!isoDate) return '';
        const d = new Date(`${isoDate}T12:00:00Z`);
        if (Number.isNaN(d.getTime())) return isoDate;
        return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    }

    function updatePreviewThumb(src) {
        const preview = document.getElementById('adminNewsImagePreview');
        const removeBtn = document.getElementById('adminNewsRemoveImageBtn');
        if (!preview) return;
        if (src) {
            preview.src = src;
            preview.hidden = false;
            if (removeBtn) removeBtn.hidden = !state.editingArticleId;
        } else {
            preview.removeAttribute('src');
            preview.hidden = true;
            if (removeBtn) removeBtn.hidden = true;
        }
    }

    function openEditorialPreview(articleData) {
        const modal = document.getElementById('adminNewsPreviewModal');
        const container = document.getElementById('adminNewsPreviewContent');
        if (!modal || !container) return;

        container.replaceChildren();

        const card = document.createElement('article');
        card.className = 'news-public-card is-preview-card';

        const imgWrap = document.createElement('div');
        imgWrap.className = 'news-public-card-media news-preview-media';
        const img = document.createElement('img');
        img.src = articleData.image_url || '../images/entrainement.png';
        img.alt = articleData.title || 'Aperçu';
        const badges = document.createElement('div');
        badges.className = 'news-badges-overlay';
        const catPill = document.createElement('span');
        catPill.className = 'news-category-badge';
        catPill.textContent = articleData.category || 'Club';
        badges.appendChild(catPill);
        if (articleData.is_featured) {
            const feat = document.createElement('span');
            feat.className = 'news-featured-badge';
            feat.textContent = '★ À la une';
            badges.appendChild(feat);
        }
        imgWrap.append(img, badges);

        const body = document.createElement('div');
        body.className = 'news-public-card-body';

        const statusRow = document.createElement('div');
        statusRow.className = 'news-meta-line';
        const statusBadge = document.createElement('span');
        statusBadge.className = `order-status-pill is-news-${articleData.status || 'brouillon'}`;
        statusBadge.textContent = `Aperçu · ${STATUS_LABELS[articleData.status] || articleData.status}`;
        const dateEl = document.createElement('time');
        dateEl.className = 'news-card-date';
        dateEl.textContent = formatDisplayDate(articleData.published_at);
        const authorEl = document.createElement('span');
        authorEl.className = 'news-card-author';
        authorEl.textContent = articleData.author_name || 'Rédaction Académie FADY';
        statusRow.append(statusBadge, dateEl, authorEl);

        const h3 = document.createElement('h3');
        h3.textContent = articleData.title || '(Titre de votre actualité)';
        const summary = document.createElement('p');
        summary.className = 'news-preview-summary';
        summary.textContent = articleData.summary || '(Résumé court affiché sur l’accueil)';
        const full = document.createElement('p');
        full.className = 'news-card-full-text';
        full.textContent = articleData.content || '(Contenu complet de l’article)';

        body.append(statusRow, h3, summary, full);
        card.append(imgWrap, body);
        container.appendChild(card);

        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
    }

    function readFormDraft() {
        return {
            title: document.getElementById('adminNewsTitle').value.trim(),
            category: document.getElementById('adminNewsCategory').value,
            published_at: document.getElementById('adminNewsDate').value,
            author_name: document.getElementById('adminNewsAuthor')?.value.trim() || 'Rédaction Académie FADY',
            image_url: state.localImageDataUrl || document.getElementById('adminNewsImage').value.trim(),
            summary: document.getElementById('adminNewsSummary').value.trim(),
            content: document.getElementById('adminNewsContent').value.trim(),
            status: document.getElementById('adminNewsStatus')?.value || 'publie',
            is_featured: Boolean(document.getElementById('adminNewsFeatured')?.checked)
        };
    }

    function resetArticleForm() {
        state.editingArticleId = null;
        state.localImageDataUrl = '';
        document.getElementById('adminNewsForm')?.reset();
        const dateInput = document.getElementById('adminNewsDate');
        if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
        const authorInput = document.getElementById('adminNewsAuthor');
        if (authorInput) authorInput.value = 'Rédaction Académie FADY';
        const statusSelect = document.getElementById('adminNewsStatus');
        if (statusSelect) statusSelect.value = 'brouillon';
        const heading = document.getElementById('adminNewsFormTitle');
        if (heading) heading.textContent = 'Créer une nouvelle actualité';
        const cancel = document.getElementById('adminNewsCancelBtn');
        if (cancel) cancel.hidden = true;
        updatePreviewThumb('');
    }

    function resetMatchForm() {
        state.editingMatchId = null;
        document.getElementById('adminMatchForm')?.reset();
        const heading = document.getElementById('adminMatchFormTitle');
        if (heading) heading.textContent = 'Ajouter un match au calendrier';
        const cancel = document.getElementById('adminMatchCancelBtn');
        if (cancel) cancel.hidden = true;
    }

    function renderNewsKpis() {
        const counts = { publie: 0, brouillon: 0, archive: 0, featured: 0 };
        state.articles.forEach((a) => {
            if (counts[a.status] !== undefined) counts[a.status] += 1;
            if (a.is_featured && a.status === 'publie') counts.featured += 1;
        });
        const set = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = String(val);
        };
        set('newsKpiPublished', counts.publie);
        set('newsKpiDrafts', counts.brouillon);
        set('newsKpiArchived', counts.archive);
        set('newsKpiFeatured', counts.featured);
    }

    function renderNewsList() {
        const tbody = document.getElementById('adminNewsBody');
        if (!tbody) return;
        tbody.replaceChildren();

        const filtered = state.articles.filter((a) => (
            state.activeStatusFilter === 'all' || a.status === state.activeStatusFilter
        ));

        if (filtered.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 5;
            td.className = 'text-center';
            td.textContent = 'Aucune actualité dans cette rubrique.';
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        filtered.forEach((article) => {
            const tr = document.createElement('tr');

            const dateTd = document.createElement('td');
            dateTd.textContent = article.published_at;

            const titleTd = document.createElement('td');
            const cell = document.createElement('div');
            cell.className = 'admin-prod-cell';
            if (article.image_url) {
                const thumb = document.createElement('img');
                thumb.src = article.image_url;
                thumb.alt = article.title;
                thumb.className = 'admin-prod-thumb';
                cell.appendChild(thumb);
            }
            const meta = document.createElement('div');
            const strong = document.createElement('strong');
            strong.textContent = `${article.is_featured ? '★ ' : ''}${article.title}`;
            const sub = document.createElement('small');
            sub.className = 'table-subtext';
            sub.textContent = article.author_name || 'Rédaction Académie FADY';
            meta.append(strong, sub);
            cell.appendChild(meta);
            titleTd.appendChild(cell);

            const catTd = document.createElement('td');
            catTd.textContent = article.category;

            const statusTd = document.createElement('td');
            const pill = document.createElement('span');
            pill.className = `order-status-pill is-news-${article.status}`;
            pill.textContent = STATUS_LABELS[article.status] || article.status;
            statusTd.appendChild(pill);

            const actTd = document.createElement('td');
            const wrap = document.createElement('div');
            wrap.className = 'admin-row-actions';

            const previewBtn = document.createElement('button');
            previewBtn.type = 'button';
            previewBtn.className = 'btn-secondary btn-sm';
            previewBtn.textContent = 'Aperçu';
            previewBtn.addEventListener('click', () => openEditorialPreview(article));

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'btn-secondary btn-sm';
            editBtn.textContent = 'Modifier';
            editBtn.addEventListener('click', () => {
                state.editingArticleId = article.id;
                state.localImageDataUrl = '';
                document.getElementById('adminNewsImageFile').value = '';
                document.getElementById('adminNewsFormTitle').textContent = `Modifier : ${article.title}`;
                document.getElementById('adminNewsTitle').value = article.title;
                document.getElementById('adminNewsCategory').value = article.category;
                document.getElementById('adminNewsDate').value = article.published_at;
                document.getElementById('adminNewsAuthor').value = article.author_name || 'Rédaction Académie FADY';
                document.getElementById('adminNewsImage').value = article.image_url || '';
                document.getElementById('adminNewsSummary').value = article.summary;
                document.getElementById('adminNewsContent').value = article.content;
                document.getElementById('adminNewsStatus').value = article.status || 'publie';
                document.getElementById('adminNewsFeatured').checked = Boolean(article.is_featured);
                document.getElementById('adminNewsCancelBtn').hidden = false;
                updatePreviewThumb(article.image_url || '');
                document.getElementById('adminNewsForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });

            const statusBtn = document.createElement('button');
            statusBtn.type = 'button';
            statusBtn.className = 'btn-secondary btn-sm';
            if (article.status === 'publie') {
                statusBtn.textContent = 'Archiver';
                statusBtn.addEventListener('click', async () => {
                    const res = await fetch(`${API_URL}/admin/news/${article.id}/archive`, {
                        method: 'POST',
                        headers: authHeaders()
                    });
                    const data = await res.json();
                    if (!res.ok) return notify(data.message || 'Échec.', 'error');
                    notify(data.message, 'info');
                    await refreshNewsAdmin();
                });
            } else {
                statusBtn.textContent = article.status === 'archive' ? 'Restaurer' : 'Publier';
                statusBtn.addEventListener('click', async () => {
                    const res = await fetch(`${API_URL}/admin/news/${article.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', ...authHeaders() },
                        body: JSON.stringify({ status: 'publie' })
                    });
                    const data = await res.json();
                    if (!res.ok) return notify(data.message || 'Échec.', 'error');
                    notify(data.message, 'success');
                    await refreshNewsAdmin();
                });
            }

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn-secondary btn-sm btn-danger-outline';
            delBtn.textContent = 'Suppr.';
            delBtn.addEventListener('click', async () => {
                if (!window.confirm(`Supprimer définitivement « ${article.title} » ?`)) return;
                const res = await fetch(`${API_URL}/admin/news/${article.id}`, {
                    method: 'DELETE',
                    headers: authHeaders()
                });
                const data = await res.json();
                if (!res.ok) return notify(data.message || 'Échec de suppression.', 'error');
                notify(data.message, 'info');
                await refreshNewsAdmin();
            });

            wrap.append(previewBtn, editBtn, statusBtn, delBtn);
            actTd.appendChild(wrap);
            tr.append(dateTd, titleTd, catTd, statusTd, actTd);
            tbody.appendChild(tr);
        });
    }

    function renderMatchesList() {
        const tbody = document.getElementById('adminMatchesBody');
        if (!tbody) return;
        tbody.replaceChildren();

        if (state.matches.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 5;
            td.className = 'text-center';
            td.textContent = 'Aucun match enregistré.';
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        state.matches.forEach((match) => {
            const tr = document.createElement('tr');
            const dateTd = document.createElement('td');
            dateTd.textContent = match.match_date;
            const vsTd = document.createElement('td');
            const strong = document.createElement('strong');
            strong.textContent = `${match.team_name} vs ${match.opponent}`;
            const sub = document.createElement('small');
            sub.className = 'table-subtext';
            sub.textContent = `${match.competition} · ${match.location}`;
            vsTd.append(strong, sub);
            const scoreTd = document.createElement('td');
            scoreTd.textContent = match.score_home !== null && match.score_away !== null
                ? `${match.score_home} – ${match.score_away}`
                : '—';
            const statusTd = document.createElement('td');
            const pill = document.createElement('span');
            pill.className = `order-status-pill is-match-${match.status}`;
            pill.textContent = MATCH_STATUS_LABELS[match.status] || match.status;
            statusTd.appendChild(pill);

            const actTd = document.createElement('td');
            const wrap = document.createElement('div');
            wrap.className = 'admin-row-actions';
            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'btn-secondary btn-sm';
            editBtn.textContent = 'Modifier';
            editBtn.addEventListener('click', () => {
                state.editingMatchId = match.id;
                document.getElementById('adminMatchFormTitle').textContent = `Modifier : ${match.team_name} vs ${match.opponent}`;
                document.getElementById('adminMatchTeam').value = match.team_name;
                document.getElementById('adminMatchOpponent').value = match.opponent;
                document.getElementById('adminMatchCompetition').value = match.competition || '';
                document.getElementById('adminMatchDate').value = match.match_date;
                document.getElementById('adminMatchLocation').value = match.location;
                document.getElementById('adminMatchStatus').value = match.status;
                document.getElementById('adminMatchScoreHome').value = match.score_home ?? '';
                document.getElementById('adminMatchScoreAway').value = match.score_away ?? '';
                document.getElementById('adminMatchNotes').value = match.notes || '';
                document.getElementById('adminMatchCancelBtn').hidden = false;
                document.getElementById('adminMatchForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn-secondary btn-sm btn-danger-outline';
            delBtn.textContent = 'Supprimer';
            delBtn.addEventListener('click', async () => {
                if (!window.confirm('Supprimer ce match du calendrier ?')) return;
                const res = await fetch(`${API_URL}/admin/matches/${match.id}`, {
                    method: 'DELETE',
                    headers: authHeaders()
                });
                const data = await res.json();
                if (!res.ok) return notify(data.message || 'Échec de suppression.', 'error');
                notify(data.message, 'info');
                await refreshNewsAdmin();
            });
            wrap.append(editBtn, delBtn);
            actTd.appendChild(wrap);
            tr.append(dateTd, vsTd, scoreTd, statusTd, actTd);
            tbody.appendChild(tr);
        });
    }

    async function refreshNewsAdmin() {
        try {
            const [newsRes, matchesRes] = await Promise.all([
                fetch(`${API_URL}/admin/news`, { headers: authHeaders() }),
                fetch(`${API_URL}/matches`)
            ]);
            if (newsRes.ok) {
                state.articles = await newsRes.json();
                renderNewsKpis();
                renderNewsList();
            }
            if (matchesRes.ok) {
                state.matches = await matchesRes.json();
                renderMatchesList();
            }
        } catch (error) {
            console.error('Échec du chargement des actualités admin:', error);
        }
    }

    async function loadMemberOrders() {
        const tbody = document.getElementById('playerOrdersBody');
        if (!tbody) return;
        try {
            const res = await fetch(`${API_URL}/my-orders`, { headers: authHeaders() });
            if (!res.ok) return;
            const orders = await res.json();
            tbody.replaceChildren();
            if (!Array.isArray(orders) || orders.length === 0) {
                const tr = document.createElement('tr');
                const td = document.createElement('td');
                td.colSpan = 5;
                td.className = 'text-center';
                td.textContent = 'Vous n’avez pas encore passé de commande sur la boutique.';
                tr.appendChild(td);
                tbody.appendChild(tr);
                return;
            }
            orders.forEach((order) => {
                const tr = document.createElement('tr');
                const numTd = document.createElement('td');
                const strong = document.createElement('strong');
                strong.textContent = order.order_number;
                numTd.appendChild(strong);
                const itemsTd = document.createElement('td');
                itemsTd.textContent = order.items.map((i) => `${i.quantity}× ${i.product_name}`).join(', ');
                const totalTd = document.createElement('td');
                totalTd.textContent = typeof formatGnf === 'function' ? formatGnf(order.total_gnf) : `${order.total_gnf} GNF`;
                const payTd = document.createElement('td');
                const pPill = document.createElement('span');
                pPill.className = `order-status-pill is-${order.payment_status}`;
                pPill.textContent = `${order.payment_method_label} · ${order.payment_status}`;
                payTd.appendChild(pPill);
                const delivTd = document.createElement('td');
                const dPill = document.createElement('span');
                dPill.className = `order-status-pill is-${order.delivery_status}`;
                dPill.textContent = order.delivery_status;
                delivTd.appendChild(dPill);
                tr.append(numTd, itemsTd, totalTd, payTd, delivTd);
                tbody.appendChild(tr);
            });
        } catch (error) {
            console.error('Impossible de charger les commandes membre:', error);
        }
    }

    function wireAdminForms() {
        document.getElementById('adminNewsCancelBtn')?.addEventListener('click', resetArticleForm);
        document.getElementById('adminMatchCancelBtn')?.addEventListener('click', resetMatchForm);

        document.querySelectorAll('[data-news-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.activeStatusFilter = btn.dataset.newsFilter || 'all';
                document.querySelectorAll('[data-news-filter]').forEach((b) => b.classList.toggle('active', b === btn));
                renderNewsList();
            });
        });

        document.getElementById('adminNewsPreviewBtn')?.addEventListener('click', () => {
            openEditorialPreview(readFormDraft());
        });

        document.querySelectorAll('[data-close-news-preview]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const modal = document.getElementById('adminNewsPreviewModal');
                if (modal) {
                    modal.classList.remove('active');
                    modal.setAttribute('aria-hidden', 'true');
                }
            });
        });

        document.getElementById('adminNewsImageFile')?.addEventListener('change', (event) => {
            const file = event.target.files?.[0];
            if (!file) {
                state.localImageDataUrl = '';
                updatePreviewThumb(document.getElementById('adminNewsImage').value.trim());
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                state.localImageDataUrl = String(reader.result || '');
                updatePreviewThumb(state.localImageDataUrl);
            };
            reader.readAsDataURL(file);
        });

        document.getElementById('adminNewsImage')?.addEventListener('input', (event) => {
            if (!state.localImageDataUrl) updatePreviewThumb(event.target.value.trim());
        });

        document.getElementById('adminNewsRemoveImageBtn')?.addEventListener('click', async () => {
            if (!state.editingArticleId) return;
            const res = await fetch(`${API_URL}/admin/news/${state.editingArticleId}/image`, {
                method: 'DELETE',
                headers: authHeaders()
            });
            const data = await res.json();
            if (!res.ok) return notify(data.message || 'Échec.', 'error');
            document.getElementById('adminNewsImage').value = '';
            document.getElementById('adminNewsImageFile').value = '';
            state.localImageDataUrl = '';
            updatePreviewThumb('');
            notify(data.message, 'info');
            await refreshNewsAdmin();
        });

        document.getElementById('adminNewsForm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const draft = readFormDraft();
            const payload = {
                title: draft.title,
                category: draft.category,
                published_at: draft.published_at,
                author_name: draft.author_name,
                image_url: document.getElementById('adminNewsImage').value.trim(),
                summary: draft.summary,
                content: draft.content,
                status: draft.status,
                is_featured: draft.is_featured
            };

            const isEdit = Boolean(state.editingArticleId);
            const res = await fetch(isEdit ? `${API_URL}/admin/news/${state.editingArticleId}` : `${API_URL}/admin/news`, {
                method: isEdit ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) return notify(data.message || 'Impossible d’enregistrer l’actualité.', 'error');

            const articleId = isEdit ? state.editingArticleId : data.id;
            const file = document.getElementById('adminNewsImageFile')?.files?.[0];
            let msg = data.message;

            if (file && articleId) {
                const formData = new FormData();
                formData.append('image', file);
                const upRes = await fetch(`${API_URL}/admin/news/${articleId}/image`, {
                    method: 'POST',
                    headers: authHeaders(),
                    body: formData
                });
                const upData = await upRes.json();
                if (!upRes.ok) return notify(upData.message || 'Article enregistré mais échec de l’upload image.', 'error');
                msg = `${data.message} Image enregistrée.`;
            }

            notify(msg, 'success');
            resetArticleForm();
            await refreshNewsAdmin();
        });

        document.getElementById('adminMatchForm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const payload = {
                team_name: document.getElementById('adminMatchTeam').value.trim(),
                opponent: document.getElementById('adminMatchOpponent').value.trim(),
                competition: document.getElementById('adminMatchCompetition').value.trim(),
                match_date: document.getElementById('adminMatchDate').value.trim(),
                location: document.getElementById('adminMatchLocation').value.trim(),
                status: document.getElementById('adminMatchStatus').value,
                score_home: document.getElementById('adminMatchScoreHome').value.trim(),
                score_away: document.getElementById('adminMatchScoreAway').value.trim(),
                notes: document.getElementById('adminMatchNotes').value.trim()
            };
            const isEdit = Boolean(state.editingMatchId);
            const res = await fetch(isEdit ? `${API_URL}/admin/matches/${state.editingMatchId}` : `${API_URL}/admin/matches`, {
                method: isEdit ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) return notify(data.message || 'Impossible d’enregistrer le match.', 'error');
            notify(data.message, 'success');
            resetMatchForm();
            await refreshNewsAdmin();
        });
    }

    window.initNewsManagement = (role) => {
        if (role === 'admin') {
            resetArticleForm();
            wireAdminForms();
            refreshNewsAdmin();
        } else {
            loadMemberOrders();
        }
    };
})();
