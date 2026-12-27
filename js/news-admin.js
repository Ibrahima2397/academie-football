(function() {
    'use strict';

    const MATCH_STATUS_LABELS = {
        programme: 'Programmé',
        termine: 'Terminé',
        reporte: 'Reporté'
    };

    const state = {
        articles: [],
        matches: [],
        editingArticleId: null,
        editingMatchId: null
    };

    function notify(msg, type = 'info') {
        if (typeof showAlert === 'function') showAlert(msg, type);
    }

    function resetArticleForm() {
        state.editingArticleId = null;
        document.getElementById('adminNewsForm')?.reset();
        const dateInput = document.getElementById('adminNewsDate');
        if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
        const pub = document.getElementById('adminNewsPublished');
        if (pub) pub.checked = true;
        const heading = document.getElementById('adminNewsFormTitle');
        if (heading) heading.textContent = 'Publier une actualité';
        const cancel = document.getElementById('adminNewsCancelBtn');
        if (cancel) cancel.hidden = true;
    }

    function resetMatchForm() {
        state.editingMatchId = null;
        document.getElementById('adminMatchForm')?.reset();
        const heading = document.getElementById('adminMatchFormTitle');
        if (heading) heading.textContent = 'Ajouter un match au calendrier';
        const cancel = document.getElementById('adminMatchCancelBtn');
        if (cancel) cancel.hidden = true;
    }

    function renderNewsList() {
        const tbody = document.getElementById('adminNewsBody');
        if (!tbody) return;
        tbody.replaceChildren();

        if (state.articles.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 5;
            td.className = 'text-center';
            td.textContent = 'Aucune actualité enregistrée.';
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        state.articles.forEach((article) => {
            const tr = document.createElement('tr');
            const dateTd = document.createElement('td');
            dateTd.textContent = article.published_at;
            const titleTd = document.createElement('td');
            const strong = document.createElement('strong');
            strong.textContent = article.title;
            titleTd.appendChild(strong);
            const catTd = document.createElement('td');
            catTd.textContent = article.category;
            const statusTd = document.createElement('td');
            const pill = document.createElement('span');
            pill.className = `order-status-pill ${article.is_published ? 'is-paye' : 'is-en_attente'}`;
            pill.textContent = article.is_published ? 'Publié' : 'Brouillon';
            statusTd.appendChild(pill);

            const actTd = document.createElement('td');
            const wrap = document.createElement('div');
            wrap.className = 'admin-row-actions';
            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'btn-secondary btn-sm';
            editBtn.textContent = 'Modifier';
            editBtn.addEventListener('click', () => {
                state.editingArticleId = article.id;
                document.getElementById('adminNewsFormTitle').textContent = `Modifier : ${article.title}`;
                document.getElementById('adminNewsTitle').value = article.title;
                document.getElementById('adminNewsCategory').value = article.category;
                document.getElementById('adminNewsDate').value = article.published_at;
                document.getElementById('adminNewsImage').value = article.image_url || '';
                document.getElementById('adminNewsSummary').value = article.summary;
                document.getElementById('adminNewsContent').value = article.content;
                document.getElementById('adminNewsPublished').checked = Boolean(article.is_published);
                document.getElementById('adminNewsCancelBtn').hidden = false;
                document.getElementById('adminNewsForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn-secondary btn-sm btn-danger-outline';
            delBtn.textContent = 'Supprimer';
            delBtn.addEventListener('click', async () => {
                if (!window.confirm(`Supprimer l’actualité « ${article.title} » ?`)) return;
                const res = await fetch(`${API_URL}/admin/news/${article.id}`, {
                    method: 'DELETE',
                    headers: authHeaders()
                });
                const data = await res.json();
                if (!res.ok) return notify(data.message || 'Échec de suppression.', 'error');
                notify(data.message, 'success');
                await refreshNewsAdmin();
            });
            wrap.append(editBtn, delBtn);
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
                notify(data.message, 'success');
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

        document.getElementById('adminNewsForm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const payload = {
                title: document.getElementById('adminNewsTitle').value.trim(),
                category: document.getElementById('adminNewsCategory').value,
                published_at: document.getElementById('adminNewsDate').value,
                image_url: document.getElementById('adminNewsImage').value.trim(),
                summary: document.getElementById('adminNewsSummary').value.trim(),
                content: document.getElementById('adminNewsContent').value.trim(),
                is_published: document.getElementById('adminNewsPublished').checked
            };
            const isEdit = Boolean(state.editingArticleId);
            const res = await fetch(isEdit ? `${API_URL}/admin/news/${state.editingArticleId}` : `${API_URL}/admin/news`, {
                method: isEdit ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json', ...authHeaders() },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) return notify(data.message || 'Impossible de publier.', 'error');
            notify(data.message, 'success');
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
