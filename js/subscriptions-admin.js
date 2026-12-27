(function() {
    'use strict';

    const TOPIC_LABELS = {
        all: 'Tous',
        club: 'Actualités',
        matchs: 'Matchs',
        detections: 'Détections',
        boutique: 'Boutique'
    };

    const state = {
        subscribers: [],
        notifications: []
    };

    function notify(message, type = 'info') {
        if (typeof showAlert === 'function') showAlert(message, type);
    }

    function formatDate(raw) {
        if (!raw) return '—';
        const d = new Date(raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`);
        if (Number.isNaN(d.getTime())) return raw;
        return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }

    function renderSummary(summary) {
        if (!summary) return;
        const set = (id, value) => {
            const el = document.getElementById(id);
            if (el) el.textContent = String(value);
        };
        set('subKpiActive', summary.active);
        set('subKpiUnsub', summary.unsubscribed);
        set('subKpiNotifs', summary.notifications_sent);
        set('subKpiMatchs', summary.topics?.matchs ?? 0);
        set('subKpiBoutique', summary.topics?.boutique ?? 0);
    }

    function renderSubscribers() {
        const tbody = document.getElementById('adminSubscribersBody');
        if (!tbody) return;

        const q = (document.getElementById('adminSubSearch')?.value || '').toLowerCase().trim();
        const statusFilter = document.getElementById('adminSubStatusFilter')?.value || 'all';
        const topicFilter = document.getElementById('adminSubTopicFilter')?.value || 'all';

        const filtered = state.subscribers.filter((sub) => {
            if (statusFilter !== 'all' && sub.status !== statusFilter) return false;
            if (topicFilter !== 'all' && !sub.topics.includes(topicFilter)) return false;
            if (q && !`${sub.email} ${sub.fullname}`.toLowerCase().includes(q)) return false;
            return true;
        });

        tbody.replaceChildren();
        if (filtered.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 5;
            td.className = 'text-center';
            td.textContent = 'Aucun abonné trouvé.';
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        filtered.forEach((sub) => {
            const tr = document.createElement('tr');

            const emailTd = document.createElement('td');
            const strong = document.createElement('strong');
            strong.textContent = sub.email;
            const nameSmall = document.createElement('small');
            nameSmall.className = 'table-subtext';
            nameSmall.textContent = sub.fullname || `Origine : ${sub.source_page}`;
            emailTd.append(strong, nameSmall);

            const topicsTd = document.createElement('td');
            const wrap = document.createElement('div');
            wrap.className = 'sub-topic-pills';
            sub.topics.forEach((t) => {
                const pill = document.createElement('span');
                pill.className = 'notif-topic-pill';
                pill.textContent = TOPIC_LABELS[t] || t;
                wrap.appendChild(pill);
            });
            topicsTd.appendChild(wrap);

            const statusTd = document.createElement('td');
            const sPill = document.createElement('span');
            sPill.className = `order-status-pill ${sub.status === 'active' ? 'is-paye' : 'is-annulee'}`;
            sPill.textContent = sub.status === 'active' ? 'Actif' : 'Désabonné';
            statusTd.appendChild(sPill);

            const dateTd = document.createElement('td');
            dateTd.textContent = formatDate(sub.consent_at);

            const actTd = document.createElement('td');
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn-secondary btn-sm btn-danger-outline';
            delBtn.textContent = 'Supprimer';
            delBtn.addEventListener('click', async () => {
                if (!window.confirm(`Supprimer définitivement ${sub.email} ?`)) return;
                const res = await fetch(`${API_URL}/admin/subscribers/${sub.id}`, {
                    method: 'DELETE',
                    headers: authHeaders()
                });
                const data = await res.json();
                if (!res.ok) return notify(data.message || 'Échec de suppression.', 'error');
                notify(data.message, 'info');
                await refreshSubscriptionsAdmin();
            });
            actTd.appendChild(delBtn);

            tr.append(emailTd, topicsTd, statusTd, dateTd, actTd);
            tbody.appendChild(tr);
        });
    }

    function renderNotifications() {
        const tbody = document.getElementById('adminNotificationsBody');
        if (!tbody) return;
        tbody.replaceChildren();

        if (state.notifications.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 5;
            td.className = 'text-center';
            td.textContent = 'Aucune notification diffusée pour le moment.';
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        state.notifications.forEach((notif) => {
            const tr = document.createElement('tr');
            const dateTd = document.createElement('td');
            dateTd.textContent = formatDate(notif.created_at);
            const titleTd = document.createElement('td');
            const strong = document.createElement('strong');
            strong.textContent = notif.title;
            const sub = document.createElement('small');
            sub.className = 'table-subtext';
            sub.textContent = notif.message;
            titleTd.append(strong, sub);

            const topicTd = document.createElement('td');
            const pill = document.createElement('span');
            pill.className = 'notif-topic-pill';
            pill.textContent = notif.topic_label || notif.topic;
            topicTd.appendChild(pill);

            const countTd = document.createElement('td');
            countTd.textContent = `${notif.recipient_count} abonné${notif.recipient_count > 1 ? 's' : ''}`;

            const actTd = document.createElement('td');
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn-secondary btn-sm btn-danger-outline';
            delBtn.textContent = 'Retirer';
            delBtn.addEventListener('click', async () => {
                if (!window.confirm('Retirer cette notification du site ?')) return;
                const res = await fetch(`${API_URL}/admin/notifications/${notif.id}`, {
                    method: 'DELETE',
                    headers: authHeaders()
                });
                const data = await res.json();
                if (!res.ok) return notify(data.message || 'Échec.', 'error');
                notify(data.message, 'info');
                await refreshSubscriptionsAdmin();
                window.FadySubscriptions?.refreshBell?.();
            });
            actTd.appendChild(delBtn);

            tr.append(dateTd, titleTd, topicTd, countTd, actTd);
            tbody.appendChild(tr);
        });
    }

    async function refreshSubscriptionsAdmin() {
        try {
            const [subRes, notifRes] = await Promise.all([
                fetch(`${API_URL}/admin/subscribers`, { headers: authHeaders() }),
                fetch(`${API_URL}/admin/notifications`, { headers: authHeaders() })
            ]);
            if (subRes.ok) {
                const data = await subRes.json();
                state.subscribers = data.subscribers || [];
                renderSummary(data.summary);
                renderSubscribers();
            }
            if (notifRes.ok) {
                state.notifications = await notifRes.json();
                renderNotifications();
            }
        } catch (error) {
            console.error('Échec du chargement des abonnements admin:', error);
        }
    }

    function wireEvents() {
        ['adminSubSearch', 'adminSubStatusFilter', 'adminSubTopicFilter'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener(id === 'adminSubSearch' ? 'input' : 'change', renderSubscribers);
        });

        document.getElementById('adminExportSubscribersBtn')?.addEventListener('click', async () => {
            try {
                const res = await fetch(`${API_URL}/admin/subscribers/export.csv`, { headers: authHeaders() });
                if (!res.ok) throw new Error('Impossible d’exporter les abonnés.');
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'abonnes-academie-fady.csv';
                a.click();
                URL.revokeObjectURL(url);
                notify('Export CSV téléchargé.', 'success');
            } catch (error) {
                notify(error.message, 'error');
            }
        });

        document.getElementById('adminNotificationForm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const submitBtn = event.currentTarget.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.disabled = true;
            try {
                const res = await fetch(`${API_URL}/admin/notifications`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...authHeaders() },
                    body: JSON.stringify({
                        title: document.getElementById('adminNotifTitle').value.trim(),
                        topic: document.getElementById('adminNotifTopic').value,
                        message: document.getElementById('adminNotifMessage').value.trim(),
                        link_url: document.getElementById('adminNotifLink').value.trim()
                    })
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.message || 'Impossible de publier l’alerte.');
                notify(data.message, 'success');
                event.currentTarget.reset();
                await refreshSubscriptionsAdmin();
                window.FadySubscriptions?.refreshBell?.();
            } catch (error) {
                notify(error.message, 'error');
            } finally {
                if (submitBtn) submitBtn.disabled = false;
            }
        });
    }

    window.initSubscriptionsManagement = (role) => {
        if (role !== 'admin') return;
        wireEvents();
        refreshSubscriptionsAdmin();
    };
})();
