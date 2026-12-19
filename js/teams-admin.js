function createCoachPhoto(team) {
    const photo = document.createElement(team.coach_photo_url ? 'img' : 'div');
    photo.className = `coach-photo${team.coach_photo_url ? '' : ' coach-photo-placeholder'}`;
    if (team.coach_photo_url) {
        photo.src = team.coach_photo_url;
        photo.alt = `Photo de l’entraîneur de ${team.name}`;
    } else {
        photo.textContent = 'FADY';
        photo.setAttribute('aria-hidden', 'true');
    }
    return photo;
}

async function refreshTeamPhotoManagement() {
    const list = document.getElementById('adminTeamPhotosList');
    const status = document.getElementById('adminTeamPhotosStatus');
    if (!list || !status) return;

    status.textContent = 'Chargement des équipes…';
    try {
        const response = await fetch(`${API_URL}/teams`);
        const teams = await response.json();
        if (!response.ok) throw new Error(teams.message || 'Impossible de charger les équipes.');

        list.replaceChildren();
        if (teams.length === 0) {
            status.textContent = 'Aucune équipe à gérer pour le moment.';
            return;
        }

        teams.forEach(team => {
            const item = document.createElement('article');
            item.className = 'admin-team-photo-item';
            item.appendChild(createCoachPhoto(team));

            const details = document.createElement('div');
            const name = document.createElement('h4');
            name.textContent = team.name;
            const coach = document.createElement('p');
            coach.textContent = team.coach_name || 'Entraîneur non assigné';
            details.append(name, coach);
            item.appendChild(details);

            const actions = document.createElement('div');
            actions.className = 'admin-team-photo-actions';
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/jpeg,image/png,image/webp';
            input.setAttribute('aria-label', `Choisir une photo pour ${team.name}`);
            input.addEventListener('change', async () => {
                const file = input.files[0];
                if (!file) return;
                status.textContent = `Enregistrement de la photo de ${team.name}…`;
                const formData = new FormData();
                formData.append('photo', file);

                try {
                    const upload = await fetch(`${API_URL}/admin/teams/${team.id}/coach-photo`, {
                        method: 'POST',
                        headers: authHeaders(),
                        body: formData
                    });
                    const result = await upload.json();
                    if (!upload.ok) throw new Error(result.message || 'La photo n’a pas pu être enregistrée.');
                    await refreshTeamPhotoManagement();
                    status.textContent = result.message;
                } catch (error) {
                    console.error('Échec de l’enregistrement de la photo d’entraîneur:', error);
                    status.textContent = error.message || 'Impossible de joindre le serveur.';
                    input.value = '';
                }
            });
            actions.appendChild(input);

            if (team.coach_photo_url) {
                const removeButton = document.createElement('button');
                removeButton.type = 'button';
                removeButton.className = 'btn-secondary';
                removeButton.textContent = 'Retirer la photo';
                removeButton.addEventListener('click', async () => {
                    status.textContent = `Suppression de la photo de ${team.name}…`;
                    try {
                        const removal = await fetch(`${API_URL}/admin/teams/${team.id}/coach-photo`, {
                            method: 'DELETE',
                            headers: authHeaders()
                        });
                        const result = await removal.json();
                        if (!removal.ok) throw new Error(result.message || 'La photo n’a pas pu être retirée.');
                        await refreshTeamPhotoManagement();
                        status.textContent = result.message;
                    } catch (error) {
                        console.error('Échec de la suppression de la photo d’entraîneur:', error);
                        status.textContent = error.message || 'Impossible de joindre le serveur.';
                    }
                });
                actions.appendChild(removeButton);
            }

            item.appendChild(actions);
            list.appendChild(item);
        });
        status.textContent = 'Sélectionnez une photo pour l’équipe concernée.';
    } catch (error) {
        console.error('Échec du chargement des photos d’entraîneurs:', error);
        status.textContent = error.message || 'Impossible de joindre le serveur.';
    }
}

window.refreshTeamPhotoManagement = refreshTeamPhotoManagement;
window.initTeamPhotoManagement = role => {
    if (role === 'admin') refreshTeamPhotoManagement();
};
