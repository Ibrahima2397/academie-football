(function() {
    'use strict';

    const FALLBACK_NEWS_IMAGE = '../images/entrainement.png';

    const MATCH_STATUS_LABELS = {
        programme: 'Programmé',
        termine: 'Terminé',
        reporte: 'Reporté'
    };

    function formatDisplayDate(isoDate) {
        if (!isoDate) return '';
        const d = new Date(`${isoDate}T12:00:00Z`);
        if (Number.isNaN(d.getTime())) return isoDate;
        return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    }

    function resolveNewsImage(url, isHome) {
        const defaultImg = isHome ? 'images/entrainement.png' : FALLBACK_NEWS_IMAGE;
        if (typeof url !== 'string' || !url.trim()) return defaultImg;
        const trimmed = url.trim();
        if (trimmed.startsWith('/')) return trimmed;
        try {
            const parsed = new URL(trimmed);
            return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : defaultImg;
        } catch {
            return defaultImg;
        }
    }

    function createNewsCard(article, { isHome = false, isSpotlight = false } = {}) {
        const card = document.createElement('article');
        card.className = `news-public-card${isSpotlight ? ' is-spotlight' : ''}`;

        const imgWrap = document.createElement('div');
        imgWrap.className = 'news-public-card-media';
        const img = document.createElement('img');
        img.src = resolveNewsImage(article.image_url, isHome);
        img.alt = article.title;
        img.loading = isSpotlight ? 'eager' : 'lazy';
        img.addEventListener('error', () => {
            const fallback = isHome ? 'images/entrainement.png' : FALLBACK_NEWS_IMAGE;
            if (!img.src.endsWith(fallback.replace('../', ''))) img.src = fallback;
        });

        const badgesWrap = document.createElement('div');
        badgesWrap.className = 'news-badges-overlay';
        const badge = document.createElement('span');
        badge.className = 'news-category-badge';
        badge.textContent = article.category || 'Club';
        badgesWrap.appendChild(badge);
        if (article.is_featured) {
            const featured = document.createElement('span');
            featured.className = 'news-featured-badge';
            featured.textContent = '★ À la une';
            badgesWrap.appendChild(featured);
        }
        imgWrap.append(img, badgesWrap);

        const body = document.createElement('div');
        body.className = 'news-public-card-body';

        const metaRow = document.createElement('div');
        metaRow.className = 'news-meta-line';
        const meta = document.createElement('time');
        meta.className = 'news-card-date';
        meta.dateTime = article.published_at || '';
        meta.textContent = formatDisplayDate(article.published_at);
        const author = document.createElement('span');
        author.className = 'news-card-author';
        author.textContent = article.author_name || 'Rédaction Académie FADY';
        metaRow.append(meta, author);

        const title = document.createElement('h3');
        title.textContent = article.title;

        const summary = document.createElement('p');
        summary.textContent = article.summary;

        body.append(metaRow, title, summary);

        if (!isHome && article.content && article.content !== article.summary) {
            const details = document.createElement('details');
            details.className = 'news-card-details';
            const sum = document.createElement('summary');
            sum.textContent = 'Lire l’article complet';
            const full = document.createElement('p');
            full.className = 'news-card-full-text';
            full.textContent = article.content;
            details.append(sum, full);
            body.appendChild(details);
        } else if (isHome) {
            const link = document.createElement('a');
            link.href = 'html/actualites.html';
            link.className = 'home-value-link';
            link.textContent = 'Lire sur la page Actualités →';
            body.appendChild(link);
        }

        card.append(imgWrap, body);
        return card;
    }

    async function loadHomeNews() {
        const grid = document.getElementById('homeNewsGrid');
        if (!grid) return;

        try {
            const res = await fetch(`${API_URL}/news?limit=3`);
            if (!res.ok) throw new Error('Impossible de charger les actualités.');
            const articles = await res.json();
            grid.replaceChildren();

            if (!Array.isArray(articles) || articles.length === 0) {
                const empty = document.createElement('p');
                empty.className = 'news-empty-note';
                empty.textContent = 'Aucune actualité publiée pour le moment. Les prochaines annonces officielles de l’Académie FADY Football apparaîtront ici.';
                grid.appendChild(empty);
                return;
            }
            articles.forEach((article) => grid.appendChild(createNewsCard(article, { isHome: true })));
        } catch {
            const fallback = document.createElement('p');
            fallback.className = 'news-empty-note';
            fallback.textContent = 'Consultez la page Actualités pour suivre la vie du club et le calendrier des matchs.';
            grid.replaceChildren(fallback);
        }
    }

    async function loadActualitesPage() {
        const grid = document.getElementById('newsArticlesGrid');
        const matchesContainer = document.getElementById('matchesCalendarContainer');
        if (!grid && !matchesContainer) return;

        const searchInput = document.getElementById('newsSearchInput');
        const categorySelect = document.getElementById('newsCategoryFilter');
        const searchStatus = document.getElementById('newsSearchStatus');
        const initialQuery = new URLSearchParams(window.location.search).get('q') || '';
        if (searchInput && initialQuery) searchInput.value = initialQuery;

        async function fetchAndRenderNews() {
            if (!grid) return;
            const q = searchInput ? searchInput.value.trim() : '';
            const category = categorySelect ? categorySelect.value : 'all';
            const params = new URLSearchParams();
            if (q) params.set('q', q);
            if (category && category !== 'all') params.set('category', category);

            try {
                const res = await fetch(`${API_URL}/news${params.toString() ? `?${params.toString()}` : ''}`);
                if (!res.ok) throw new Error('Impossible de charger les actualités.');
                const articles = await res.json();
                grid.replaceChildren();

                if (searchStatus) {
                    if (q) {
                        searchStatus.textContent = `${articles.length} résultat${articles.length > 1 ? 's' : ''} pour « ${q} ».`;
                    } else {
                        searchStatus.textContent = articles.length > 0
                            ? `${articles.length} actualité${articles.length > 1 ? 's' : ''} publiée${articles.length > 1 ? 's' : ''}.`
                            : '';
                    }
                }

                if (!Array.isArray(articles) || articles.length === 0) {
                    const empty = document.createElement('p');
                    empty.className = 'news-empty-note';
                    empty.textContent = q
                        ? `Aucune actualité trouvée pour « ${q} ». Essayez un autre mot-clé.`
                        : 'Aucune actualité publiée pour le moment. Les administrateurs peuvent créer, prévisualiser et publier depuis Mon espace → Actualités & Matchs.';
                    grid.appendChild(empty);
                    return;
                }

                articles.forEach((article, idx) => {
                    const isSpotlight = !q && category === 'all' && idx === 0 && (article.is_featured || articles.length >= 2);
                    grid.appendChild(createNewsCard(article, { isHome: false, isSpotlight }));
                });
            } catch {
                const err = document.createElement('p');
                err.className = 'news-empty-note';
                err.textContent = 'Impossible de charger les actualités pour le moment.';
                grid.replaceChildren(err);
            }
        }

        async function fetchAndRenderMatches() {
            if (!matchesContainer) return;
            try {
                const res = await fetch(`${API_URL}/matches`);
                if (!res.ok) throw new Error('Calendrier indisponible.');
                const matches = await res.json();
                matchesContainer.replaceChildren();

                if (!Array.isArray(matches) || matches.length === 0) {
                    const empty = document.createElement('p');
                    empty.className = 'news-empty-note';
                    empty.textContent = 'Aucun match programmé pour le moment. Contactez l’académie pour confirmer les prochaines rencontres.';
                    matchesContainer.appendChild(empty);
                    return;
                }

                matches.forEach((match) => {
                    const card = document.createElement('article');
                    card.className = 'match-event-card';

                    const dateBlock = document.createElement('div');
                    dateBlock.className = 'match-event-date';
                    dateBlock.textContent = match.match_date;

                    const info = document.createElement('div');
                    info.className = 'match-event-info';
                    const comp = document.createElement('span');
                    comp.className = 'match-event-comp';
                    comp.textContent = match.competition || 'Match amical';
                    const vs = document.createElement('h3');
                    vs.textContent = `${match.team_name} vs ${match.opponent}`;
                    const loc = document.createElement('p');
                    loc.textContent = match.location;
                    info.append(comp, vs, loc);
                    if (match.notes) {
                        const notes = document.createElement('small');
                        notes.textContent = match.notes;
                        info.appendChild(notes);
                    }

                    const statusWrap = document.createElement('div');
                    statusWrap.className = 'match-event-score';
                    if (match.status === 'termine' && match.score_home !== null && match.score_away !== null) {
                        const score = document.createElement('strong');
                        score.textContent = `${match.score_home} – ${match.score_away}`;
                        statusWrap.appendChild(score);
                    }
                    const pill = document.createElement('span');
                    pill.className = `order-status-pill is-match-${match.status}`;
                    pill.textContent = MATCH_STATUS_LABELS[match.status] || match.status;
                    statusWrap.appendChild(pill);

                    card.append(dateBlock, info, statusWrap);
                    matchesContainer.appendChild(card);
                });
            } catch {
                const err = document.createElement('p');
                err.className = 'news-empty-note';
                err.textContent = 'Impossible de charger le calendrier des matchs.';
                matchesContainer.replaceChildren(err);
            }
        }

        document.getElementById('newsFilterForm')?.addEventListener('submit', (event) => {
            event.preventDefault();
            fetchAndRenderNews();
        });
        categorySelect?.addEventListener('change', fetchAndRenderNews);
        searchInput?.addEventListener('input', () => {
            clearTimeout(window.__newsSearchTimer);
            window.__newsSearchTimer = setTimeout(fetchAndRenderNews, 250);
        });

        await Promise.all([fetchAndRenderNews(), fetchAndRenderMatches()]);
    }

    document.addEventListener('DOMContentLoaded', () => {
        loadHomeNews();
        loadActualitesPage();
    });
})();
