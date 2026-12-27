(function() {
    'use strict';

    const READ_NOTIFS_KEY = 'fady_read_notifications_v1';
    const SUB_TOKEN_KEY = 'fady_subscription_token';

    const TOPICS = [
        { id: 'club', label: 'Actualités du club', icon: 'fas fa-newspaper', desc: 'Annonces officielles et vie de l’académie' },
        { id: 'matchs', label: 'Matchs & résultats', icon: 'fas fa-futbol', desc: 'Calendrier, scores et matchs en direct' },
        { id: 'detections', label: 'Détections & inscriptions', icon: 'fas fa-user-plus', desc: 'Sessions de recrutement et rentrées' },
        { id: 'boutique', label: 'Boutique & offres', icon: 'fas fa-shopping-bag', desc: 'Nouveaux maillots et équipements' }
    ];

    function notify(message, type = 'info') {
        if (typeof showAlert === 'function') showAlert(message, type);
    }

    function getSubPagePath() {
        return window.location.pathname.includes('/html/') ? 'abonnements.html' : 'html/abonnements.html';
    }

    function getReadIds() {
        try {
            const parsed = JSON.parse(localStorage.getItem(READ_NOTIFS_KEY) || '[]');
            return new Set(Array.isArray(parsed) ? parsed.map(Number) : []);
        } catch {
            return new Set();
        }
    }

    function saveReadIds(set) {
        localStorage.setItem(READ_NOTIFS_KEY, JSON.stringify([...set].slice(-100)));
    }

    function formatShortDate(raw) {
        if (!raw) return '';
        const d = new Date(raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`);
        if (Number.isNaN(d.getTime())) return '';
        return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
    }

    function isSafeHref(url) {
        if (!url) return false;
        const trimmed = String(url).trim();
        if (trimmed.startsWith('/')) return true;
        try {
            const parsed = new URL(trimmed);
            return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch {
            return false;
        }
    }

    // 1. Flux de notifications en direct dans la cloche navbar (toutes les pages)
    async function hydrateNotificationBell() {
        const notifPanel = document.getElementById('notifPanel');
        const notifBtn = document.getElementById('notifBtn');
        if (!notifPanel || !notifBtn) return;

        let badge = notifBtn.querySelector('.notif-badge');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'notif-badge';
            notifBtn.appendChild(badge);
        }

        let notifications = [];
        try {
            const res = await fetch(`${API_URL}/notifications?limit=8`);
            if (res.ok) notifications = await res.json();
        } catch {
            notifications = [];
        }

        const readIds = getReadIds();
        const unreadCount = notifications.filter((n) => !readIds.has(Number(n.id))).length;
        badge.textContent = String(unreadCount);
        badge.hidden = unreadCount === 0;

        notifPanel.replaceChildren();
        const header = document.createElement('div');
        header.className = 'notif-header';
        const title = document.createElement('strong');
        title.textContent = 'Alertes du Club';
        const markReadBtn = document.createElement('button');
        markReadBtn.type = 'button';
        markReadBtn.className = 'notif-mark-read-btn';
        markReadBtn.textContent = 'Tout lire';
        markReadBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            const next = getReadIds();
            notifications.forEach((n) => next.add(Number(n.id)));
            saveReadIds(next);
            badge.textContent = '0';
            badge.hidden = true;
            notifPanel.querySelectorAll('.notif-item').forEach((item) => item.classList.remove('is-unread'));
        });
        header.append(title, markReadBtn);
        notifPanel.appendChild(header);

        const body = document.createElement('div');
        body.className = 'notif-list-live';
        if (!Array.isArray(notifications) || notifications.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'notif-empty-state';
            empty.textContent = 'Aucune nouvelle alerte pour le moment. Abonnez-vous pour être prévenu des annonces du club.';
            body.appendChild(empty);
        } else {
            notifications.forEach((notif) => {
                const isUnread = !readIds.has(Number(notif.id));
                const tag = isSafeHref(notif.link_url) ? 'a' : 'div';
                const item = document.createElement(tag);
                item.className = `notif-item${isUnread ? ' is-unread' : ''}`;
                if (tag === 'a') item.href = notif.link_url;

                const top = document.createElement('div');
                top.className = 'notif-item-top';
                const topicPill = document.createElement('span');
                topicPill.className = 'notif-topic-pill';
                topicPill.textContent = notif.topic_label || 'Club';
                const dateEl = document.createElement('small');
                dateEl.textContent = formatShortDate(notif.created_at);
                top.append(topicPill, dateEl);

                const itemTitle = document.createElement('strong');
                itemTitle.textContent = notif.title;
                const itemMsg = document.createElement('p');
                itemMsg.textContent = notif.message;

                item.append(top, itemTitle, itemMsg);
                item.addEventListener('click', () => {
                    const next = getReadIds();
                    next.add(Number(notif.id));
                    saveReadIds(next);
                });
                body.appendChild(item);
            });
        }
        notifPanel.appendChild(body);

        const footer = document.createElement('div');
        footer.className = 'notif-panel-footer';
        const manageLink = document.createElement('a');
        manageLink.href = getSubPagePath();
        manageLink.textContent = 'Gérer mes abonnements & alertes →';
        footer.appendChild(manageLink);
        notifPanel.appendChild(footer);
    }

    // 2. Module Newsletter & Alertes style grand club (injecté automatiquement avant le footer sur les pages clés)
    function buildNewsletterSection(mountPoint) {
        if (!mountPoint || mountPoint.dataset.hydrated === '1') return;
        mountPoint.dataset.hydrated = '1';

        const sourcePage = mountPoint.dataset.sourcePage || window.location.pathname.split('/').pop() || 'index.html';
        const manageHref = getSubPagePath();

        mountPoint.className = 'club-newsletter-section';
        mountPoint.setAttribute('aria-label', 'Abonnement aux actualités et notifications');

        const inner = document.createElement('div');
        inner.className = 'container club-newsletter-inner';

        const copy = document.createElement('div');
        copy.className = 'club-newsletter-copy';
        const eyebrow = document.createElement('span');
        eyebrow.className = 'club-newsletter-eyebrow';
        const bellIcon = document.createElement('i');
        bellIcon.className = 'fas fa-bell';
        bellIcon.setAttribute('aria-hidden', 'true');
        eyebrow.append(bellIcon, ' Club Officiel · Alertes & Newsletter');

        const heading = document.createElement('h2');
        heading.textContent = 'Ne manquez aucune actualité de l’Académie FADY';

        const desc = document.createElement('p');
        desc.textContent = 'Comme les grands clubs, choisissez exactement les thématiques qui vous intéressent : matchs, détections, actualités ou nouveautés boutique. Désabonnement libre en un clic.';

        copy.append(eyebrow, heading, desc);

        const form = document.createElement('form');
        form.className = 'club-newsletter-form';
        form.noValidate = true;

        const topicsGrid = document.createElement('div');
        topicsGrid.className = 'newsletter-topics-grid';
        topicsGrid.setAttribute('role', 'group');
        topicsGrid.setAttribute('aria-label', 'Choisissez vos thématiques');

        TOPICS.forEach((topic) => {
            const label = document.createElement('label');
            label.className = 'newsletter-topic-chip is-checked';
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.name = 'topics';
            checkbox.value = topic.id;
            checkbox.checked = true;
            checkbox.addEventListener('change', () => {
                label.classList.toggle('is-checked', checkbox.checked);
            });
            const icon = document.createElement('i');
            icon.className = topic.icon;
            icon.setAttribute('aria-hidden', 'true');
            const text = document.createElement('span');
            text.textContent = topic.label;
            label.append(checkbox, icon, text);
            topicsGrid.appendChild(label);
        });

        const inputsRow = document.createElement('div');
        inputsRow.className = 'newsletter-inputs-row';

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.placeholder = 'Votre prénom / nom (optionnel)';
        nameInput.maxLength = 100;
        nameInput.setAttribute('aria-label', 'Votre nom');

        const emailInput = document.createElement('input');
        emailInput.type = 'email';
        emailInput.required = true;
        emailInput.placeholder = 'Votre adresse email *';
        emailInput.maxLength = 254;
        emailInput.setAttribute('aria-label', 'Votre adresse email');

        const submitBtn = document.createElement('button');
        submitBtn.type = 'submit';
        submitBtn.className = 'newsletter-submit-btn';
        const sendIcon = document.createElement('i');
        sendIcon.className = 'fas fa-paper-plane';
        sendIcon.setAttribute('aria-hidden', 'true');
        submitBtn.append(sendIcon, ' S’abonner');

        inputsRow.append(nameInput, emailInput, submitBtn);

        const consentLabel = document.createElement('label');
        consentLabel.className = 'newsletter-consent-row';
        const consentCheck = document.createElement('input');
        consentCheck.type = 'checkbox';
        consentCheck.required = true;
        const consentText = document.createElement('span');
        consentText.textContent = 'J’accepte de recevoir les notifications sélectionnées de l’Académie FADY Football. Je peux modifier mes préférences ou me désabonner à tout moment.';
        consentLabel.append(consentCheck, consentText);

        const feedback = document.createElement('div');
        feedback.className = 'newsletter-feedback';
        feedback.setAttribute('role', 'status');
        feedback.setAttribute('aria-live', 'polite');
        feedback.hidden = true;

        const footerLinks = document.createElement('p');
        footerLinks.className = 'newsletter-manage-link';
        const savedToken = localStorage.getItem(SUB_TOKEN_KEY);
        const link = document.createElement('a');
        link.href = savedToken ? `${manageHref}?token=${encodeURIComponent(savedToken)}` : manageHref;
        link.textContent = 'Gérer mes préférences ou me désabonner →';
        footerLinks.appendChild(link);

        form.append(topicsGrid, inputsRow, consentLabel, feedback, footerLinks);

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            feedback.hidden = true;
            feedback.className = 'newsletter-feedback';

            const selectedTopics = Array.from(form.querySelectorAll('input[name="topics"]:checked')).map((el) => el.value);
            const email = emailInput.value.trim();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
                feedback.textContent = 'Veuillez saisir une adresse email valide.';
                feedback.classList.add('is-error');
                feedback.hidden = false;
                return;
            }
            if (selectedTopics.length === 0) {
                feedback.textContent = 'Sélectionnez au moins une thématique.';
                feedback.classList.add('is-error');
                feedback.hidden = false;
                return;
            }
            if (!consentCheck.checked) {
                feedback.textContent = 'Veuillez cocher la case de consentement pour confirmer votre abonnement.';
                feedback.classList.add('is-error');
                feedback.hidden = false;
                return;
            }

            submitBtn.disabled = true;
            try {
                const res = await fetch(`${API_URL}/subscriptions`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        email,
                        fullname: nameInput.value.trim(),
                        topics: selectedTopics,
                        consent: true,
                        source_page: sourcePage
                    })
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.message || 'Impossible d’enregistrer votre abonnement.');

                if (data.unsubscribe_token) {
                    localStorage.setItem(SUB_TOKEN_KEY, data.unsubscribe_token);
                    link.href = `${manageHref}?token=${encodeURIComponent(data.unsubscribe_token)}`;
                }
                feedback.textContent = data.message;
                feedback.classList.add('is-success');
                feedback.hidden = false;
                notify(data.message, 'success');
                emailInput.value = '';
                nameInput.value = '';
                consentCheck.checked = false;
            } catch (error) {
                feedback.textContent = error.message;
                feedback.classList.add('is-error');
                feedback.hidden = false;
                notify(error.message, 'error');
            } finally {
                submitBtn.disabled = false;
            }
        });

        inner.append(copy, form);
        mountPoint.appendChild(inner);
    }

    // 3. Page dédiée Centre de Préférences & Désabonnement (abonnements.html)
    async function initPreferenceCenterPage() {
        const manageCard = document.getElementById('subManageCard');
        const unsubForm = document.getElementById('subQuickUnsubForm');
        const subscribeForm = document.getElementById('subCenterNewForm');
        if (!manageCard && !unsubForm) return;

        const params = new URLSearchParams(window.location.search);
        const token = params.get('token') || localStorage.getItem(SUB_TOKEN_KEY) || '';

        if (manageCard && /^[a-f0-9]{48}$/.test(token)) {
            try {
                const res = await fetch(`${API_URL}/subscriptions/manage?token=${encodeURIComponent(token)}`);
                if (res.ok) {
                    const data = await res.json();
                    manageCard.hidden = false;
                    document.getElementById('manageSubEmail').textContent = data.email;
                    document.getElementById('manageSubName').value = data.fullname || '';
                    const badge = document.getElementById('manageSubStatusBadge');
                    badge.textContent = data.status === 'active' ? 'Abonnement actif' : 'Désabonné';
                    badge.className = `order-status-pill ${data.status === 'active' ? 'is-paye' : 'is-annulee'}`;

                    manageCard.querySelectorAll('input[name="manageTopics"]').forEach((checkbox) => {
                        checkbox.checked = data.topics.includes(checkbox.value);
                    });

                    document.getElementById('manageSubSaveForm')?.addEventListener('submit', async (event) => {
                        event.preventDefault();
                        const statusEl = document.getElementById('manageSubFeedback');
                        const selected = Array.from(manageCard.querySelectorAll('input[name="manageTopics"]:checked')).map((el) => el.value);
                        try {
                            const putRes = await fetch(`${API_URL}/subscriptions/manage`, {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    token,
                                    fullname: document.getElementById('manageSubName').value.trim(),
                                    topics: selected
                                })
                            });
                            const putData = await putRes.json();
                            if (!putRes.ok) throw new Error(putData.message);
                            statusEl.textContent = putData.message;
                            badge.textContent = 'Abonnement actif';
                            badge.className = 'order-status-pill is-paye';
                            notify(putData.message, 'success');
                        } catch (error) {
                            statusEl.textContent = error.message;
                            notify(error.message, 'error');
                        }
                    });

                    document.getElementById('manageSubUnsubBtn')?.addEventListener('click', async () => {
                        if (!window.confirm('Confirmer votre désabonnement immédiat ?')) return;
                        const statusEl = document.getElementById('manageSubFeedback');
                        try {
                            const uRes = await fetch(`${API_URL}/subscriptions/unsubscribe`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ token })
                            });
                            const uData = await uRes.json();
                            if (!uRes.ok) throw new Error(uData.message);
                            statusEl.textContent = uData.message;
                            badge.textContent = 'Désabonné';
                            badge.className = 'order-status-pill is-annulee';
                            notify(uData.message, 'info');
                        } catch (error) {
                            statusEl.textContent = error.message;
                            notify(error.message, 'error');
                        }
                    });
                }
            } catch {
                // ignore
            }
        }

        unsubForm?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const statusEl = document.getElementById('subQuickUnsubStatus');
            const email = document.getElementById('subQuickUnsubEmail').value.trim();
            try {
                const res = await fetch(`${API_URL}/subscriptions/unsubscribe`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email })
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.message);
                statusEl.textContent = data.message;
                unsubForm.reset();
                notify(data.message, 'info');
            } catch (error) {
                statusEl.textContent = error.message;
                notify(error.message, 'error');
            }
        });

        if (subscribeForm) {
            subscribeForm.addEventListener('submit', async (event) => {
                event.preventDefault();
                const statusEl = document.getElementById('subCenterNewStatus');
                const topics = Array.from(subscribeForm.querySelectorAll('input[name="centerTopics"]:checked')).map((el) => el.value);
                try {
                    const res = await fetch(`${API_URL}/subscriptions`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            email: document.getElementById('subCenterEmail').value.trim(),
                            fullname: document.getElementById('subCenterName').value.trim(),
                            topics,
                            consent: document.getElementById('subCenterConsent').checked,
                            source_page: 'abonnements.html'
                        })
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.message);
                    if (data.unsubscribe_token) {
                        localStorage.setItem(SUB_TOKEN_KEY, data.unsubscribe_token);
                        window.location.search = `?token=${encodeURIComponent(data.unsubscribe_token)}`;
                        return;
                    }
                    statusEl.textContent = data.message;
                    notify(data.message, 'success');
                } catch (error) {
                    statusEl.textContent = error.message;
                    notify(error.message, 'error');
                }
            });
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        hydrateNotificationBell();
        document.querySelectorAll('[data-newsletter-banner]').forEach(buildNewsletterSection);
        initPreferenceCenterPage();
    });

    window.FadySubscriptions = {
        refreshBell: hydrateNotificationBell,
        TOPICS
    };
})();
