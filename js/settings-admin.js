(function() {
    const MIN_TROPHY_STARS = 0;
    const MAX_TROPHY_STARS = 50;

    function clampStars(value) {
        const parsed = Number.parseInt(value, 10);
        if (!Number.isSafeInteger(parsed)) return null;
        if (parsed < MIN_TROPHY_STARS) return MIN_TROPHY_STARS;
        if (parsed > MAX_TROPHY_STARS) return MAX_TROPHY_STARS;
        return parsed;
    }

    function updatePreview(count) {
        const preview = document.getElementById('adminTrophyStarsPreview');
        const label = document.getElementById('adminTrophyStarsCountLabel');
        if (preview && typeof window.renderTrophyStarsInto === 'function') {
            window.renderTrophyStarsInto(preview, count);
        }
        if (label) {
            const starWord = count > 1 ? 'étoiles' : 'étoile';
            const trophyWord = count > 1 ? 'trophées' : 'trophée';
            label.textContent = count === 0
                ? 'Aucune étoile affichée (0 trophée)'
                : `${count} ${starWord} affichée${count > 1 ? 's' : ''} (${count} ${trophyWord})`;
        }
    }

    async function initClubSettingsManagement(role) {
        if (role !== 'admin') return;

        const form = document.getElementById('adminTrophyStarsForm');
        const input = document.getElementById('adminTrophyStarsInput');
        const minusBtn = document.getElementById('adminTrophyStarsMinus');
        const plusBtn = document.getElementById('adminTrophyStarsPlus');
        const saveBtn = document.getElementById('adminTrophyStarsSave');
        const status = document.getElementById('adminTrophyStarsStatus');
        if (!form || !input || !status) return;

        try {
            const response = await fetch(`${API_URL}/settings`);
            if (response.ok) {
                const data = await response.json();
                const current = clampStars(data.trophy_stars);
                const value = current === null ? 2 : current;
                input.value = String(value);
                updatePreview(value);
            }
        } catch (error) {
            console.error('Impossible de charger le nombre d’étoiles:', error);
            updatePreview(clampStars(input.value) ?? 2);
        }

        const syncFromInput = () => {
            const parsed = Number.parseInt(input.value, 10);
            if (!Number.isSafeInteger(parsed)) return;
            const bounded = Math.min(MAX_TROPHY_STARS, Math.max(MIN_TROPHY_STARS, parsed));
            updatePreview(bounded);
        };

        input.addEventListener('input', syncFromInput);

        if (minusBtn) {
            minusBtn.addEventListener('click', () => {
                const current = clampStars(input.value) ?? 0;
                const next = Math.max(MIN_TROPHY_STARS, current - 1);
                input.value = String(next);
                updatePreview(next);
                status.textContent = '';
            });
        }

        if (plusBtn) {
            plusBtn.addEventListener('click', () => {
                const current = clampStars(input.value) ?? 0;
                const next = Math.min(MAX_TROPHY_STARS, current + 1);
                input.value = String(next);
                updatePreview(next);
                status.textContent = '';
            });
        }

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const rawValue = input.value.trim();
            const parsed = Number(rawValue);
            if (rawValue === '' || !Number.isSafeInteger(parsed) || parsed < MIN_TROPHY_STARS || parsed > MAX_TROPHY_STARS) {
                status.className = 'trophy-admin-status is-error';
                status.textContent = `Entrez un nombre entier compris entre ${MIN_TROPHY_STARS} et ${MAX_TROPHY_STARS}.`;
                return;
            }

            if (saveBtn) saveBtn.disabled = true;
            status.className = 'trophy-admin-status';
            status.textContent = 'Enregistrement des étoiles en cours…';

            try {
                const response = await fetch(`${API_URL}/admin/settings`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        ...authHeaders()
                    },
                    body: JSON.stringify({ trophy_stars: parsed })
                });
                const result = await response.json();
                if (!response.ok) {
                    throw new Error(result.message || 'Impossible de mettre à jour les étoiles.');
                }

                input.value = String(result.trophy_stars);
                updatePreview(result.trophy_stars);
                if (typeof window.applyClubTrophyStars === 'function') {
                    window.applyClubTrophyStars(result.trophy_stars);
                }
                status.className = 'trophy-admin-status is-success';
                status.textContent = result.message;
                if (typeof showAlert === 'function') {
                    showAlert(result.message, 'success');
                }
            } catch (error) {
                console.error('Échec de la mise à jour des étoiles:', error);
                status.className = 'trophy-admin-status is-error';
                status.textContent = error.message || 'Erreur de connexion au serveur.';
            } finally {
                if (saveBtn) saveBtn.disabled = false;
            }
        });
    }

    window.initClubSettingsManagement = initClubSettingsManagement;
})();
