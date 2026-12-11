document.addEventListener('DOMContentLoaded', initDirectorsPage);

function isDirectorPhotoUrl(url) {
    return typeof url === 'string'
        && (/^\/images\/dirigeants\/[a-z0-9-]+\.svg$/i.test(url)
            || /^\/uploads\/directors\/[a-f0-9]{36}\.(jpg|png|webp)$/i.test(url));
}

function initDirectorsPage() {
    const grid = document.getElementById('directorsGrid');
    if (!grid) return;

    const status = document.getElementById('directorsStatus');
    const details = document.getElementById('directorDetails');
    const detailsName = document.getElementById('directorDetailsName');
    const detailsRole = document.getElementById('directorDetailsRole');
    const detailsBio = document.getElementById('directorDetailsBio');

    function showDirectorDetails(director, button) {
        grid.querySelectorAll('.director-card').forEach((card) => {
            const selected = card.contains(button);
            card.classList.toggle('is-selected', selected);
            card.querySelector('.director-profile-button').setAttribute('aria-expanded', String(selected));
        });

        detailsName.textContent = director.fullname || director.role;
        detailsRole.textContent = director.role;
        detailsBio.textContent = director.bio || 'Le parcours de ce dirigeant sera bientôt publié.';
        details.hidden = false;
    }

    async function loadDirectors() {
        try {
            const response = await fetch(`${API_URL}/directors`);
            if (!response.ok) throw new Error('Les profils des dirigeants sont indisponibles.');

            const directors = await response.json();
            if (!Array.isArray(directors)) throw new Error('La liste des dirigeants reçue est invalide.');

            grid.replaceChildren();
            directors.forEach((director) => {
                const card = document.createElement('article');
                card.className = 'director-card';

                const profileButton = document.createElement('button');
                profileButton.type = 'button';
                profileButton.className = 'director-profile-button';
                profileButton.setAttribute('aria-controls', 'directorDetails');
                profileButton.setAttribute('aria-expanded', 'false');
                profileButton.setAttribute('aria-label', `Voir le parcours : ${director.fullname || director.role}`);

                const photo = document.createElement('img');
                photo.src = isDirectorPhotoUrl(director.photo_url)
                    ? director.photo_url
                    : '/images/dirigeants/president.svg';
                photo.alt = `Portrait de ${director.fullname || director.role}`;
                photo.loading = 'lazy';
                photo.addEventListener('error', () => {
                    photo.src = '/images/dirigeants/president.svg';
                }, { once: true });

                const role = document.createElement('p');
                role.className = 'director-role';
                role.textContent = director.role;

                profileButton.appendChild(photo);
                profileButton.addEventListener('click', () => showDirectorDetails(director, profileButton));
                card.append(profileButton);
                if (director.fullname) {
                    const name = document.createElement('h3');
                    name.textContent = director.fullname;
                    card.appendChild(name);
                }
                card.appendChild(role);
                grid.appendChild(card);
            });

            status.hidden = directors.length > 0;
            status.textContent = directors.length
                ? ''
                : 'Aucun profil de dirigeant n’est publié pour le moment.';
        } catch (error) {
            status.textContent = 'Les profils des dirigeants ne sont pas disponibles pour le moment.';
            status.hidden = false;
            console.error('Échec du chargement des profils des dirigeants:', error);
        }
    }

    loadDirectors();
}
