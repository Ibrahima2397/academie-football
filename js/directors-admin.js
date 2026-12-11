(function() {
    const adminDirectorsEndpoint = `${API_URL}/admin/directors`;

    window.initDirectorManagement = function(role) {
        const form = document.getElementById('adminDirectorForm');
        if (!form || role !== 'admin') return;

        const status = document.getElementById('adminDirectorsStatus');
        const list = document.getElementById('adminDirectorsList');
        const idInput = document.getElementById('adminDirectorId');
        const nameInput = document.getElementById('adminDirectorName');
        const roleInput = document.getElementById('adminDirectorRole');
        const bioInput = document.getElementById('adminDirectorBio');
        const photoInput = document.getElementById('adminDirectorPhoto');
        const photoRequired = document.getElementById('adminDirectorPhotoRequired');
        const saveButton = document.getElementById('adminDirectorSave');
        const cancelButton = document.getElementById('adminDirectorCancel');

        function setStatus(message, isError = false) {
            status.textContent = message;
            status.classList.toggle('is-error', isError);
        }

        function resetForm() {
            form.reset();
            idInput.value = '';
            photoInput.required = true;
            photoRequired.hidden = false;
            saveButton.innerHTML = '<i class="fas fa-save"></i> Ajouter le dirigeant';
            cancelButton.hidden = true;
        }

        function isSafeDirectorPhoto(url) {
            return /^\/images\/dirigeants\/[a-z0-9-]+\.svg$/i.test(url)
                || /^\/uploads\/directors\/[a-f0-9]{36}\.(jpg|png|webp)$/i.test(url);
        }

        function renderDirectors(directors) {
            list.replaceChildren();
            if (directors.length === 0) {
                const empty = document.createElement('p');
                empty.className = 'admin-directors-empty';
                empty.textContent = 'Aucun dirigeant enregistré.';
                list.appendChild(empty);
                return;
            }

            directors.forEach((director) => {
                const item = document.createElement('article');
                item.className = 'admin-director-item';

                const photo = document.createElement('img');
                photo.src = isSafeDirectorPhoto(director.photo_url)
                    ? director.photo_url
                    : '/images/dirigeants/president.svg';
                photo.alt = '';

                const details = document.createElement('div');
                details.className = 'admin-director-item-details';
                const name = document.createElement('strong');
                name.textContent = director.fullname || 'Nom à compléter';
                const title = document.createElement('span');
                title.textContent = director.role;
                details.append(name, title);

                const actions = document.createElement('div');
                actions.className = 'admin-director-item-actions';
                const editButton = document.createElement('button');
                editButton.type = 'button';
                editButton.className = 'btn-secondary';
                editButton.dataset.action = 'edit';
                editButton.dataset.id = director.id;
                editButton.textContent = 'Modifier';
                const deleteButton = document.createElement('button');
                deleteButton.type = 'button';
                deleteButton.className = 'btn-danger';
                deleteButton.dataset.action = 'delete';
                deleteButton.dataset.id = director.id;
                deleteButton.textContent = 'Supprimer';
                actions.append(editButton, deleteButton);
                item.append(photo, details, actions);
                list.appendChild(item);
            });
        }

        async function loadDirectors() {
            setStatus('Chargement des dirigeants…');
            const response = await fetch(`${API_URL}/directors`, { headers: authHeaders() });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message || 'Impossible de charger les dirigeants.');
            renderDirectors(result);
            setStatus('');
            return result;
        }

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            saveButton.disabled = true;
            setStatus('Enregistrement du profil…');
            const directorId = idInput.value;
            const formData = new FormData();
            formData.set('fullname', nameInput.value.trim());
            formData.set('role', roleInput.value.trim());
            formData.set('bio', bioInput.value.trim());
            if (photoInput.files[0]) formData.set('photo', photoInput.files[0]);

            try {
                const response = await fetch(
                    directorId ? `${adminDirectorsEndpoint}/${encodeURIComponent(directorId)}` : adminDirectorsEndpoint,
                    {
                        method: directorId ? 'PUT' : 'POST',
                        headers: authHeaders(),
                        body: formData
                    }
                );
                const result = await response.json();
                if (!response.ok) throw new Error(result.message || 'Impossible d’enregistrer ce profil.');
                resetForm();
                await loadDirectors();
                setStatus(result.message);
            } catch (error) {
                setStatus(error.message, true);
                console.error('Échec de l’enregistrement du dirigeant:', error);
            } finally {
                saveButton.disabled = false;
            }
        });

        list.addEventListener('click', async (event) => {
            const button = event.target.closest('button[data-action]');
            if (!button) return;

            if (button.dataset.action === 'edit') {
                try {
                    const directors = await loadDirectors();
                    const director = directors.find((item) => String(item.id) === button.dataset.id);
                    if (!director) throw new Error('Ce profil n’existe plus.');
                    idInput.value = director.id;
                    nameInput.value = director.fullname || '';
                    roleInput.value = director.role || '';
                    bioInput.value = director.bio || '';
                    photoInput.value = '';
                    photoInput.required = false;
                    photoRequired.hidden = true;
                    saveButton.innerHTML = '<i class="fas fa-save"></i> Enregistrer les modifications';
                    cancelButton.hidden = false;
                    setStatus(`Modification du profil de ${director.fullname || director.role}.`);
                    nameInput.focus();
                } catch (error) {
                    setStatus(error.message, true);
                }
                return;
            }

            if (button.dataset.action === 'delete'
                && window.confirm('Supprimer définitivement ce profil de dirigeant ?')) {
                button.disabled = true;
                try {
                    const response = await fetch(`${adminDirectorsEndpoint}/${encodeURIComponent(button.dataset.id)}`, {
                        method: 'DELETE',
                        headers: authHeaders()
                    });
                    const result = await response.json();
                    if (!response.ok) throw new Error(result.message || 'Impossible de supprimer ce profil.');
                    if (idInput.value === button.dataset.id) resetForm();
                    await loadDirectors();
                    setStatus(result.message);
                } catch (error) {
                    setStatus(error.message, true);
                    console.error('Échec de la suppression du dirigeant:', error);
                } finally {
                    button.disabled = false;
                }
            }
        });

        cancelButton.addEventListener('click', () => {
            resetForm();
            setStatus('');
        });

        loadDirectors().catch((error) => {
            setStatus(error.message, true);
            console.error('Échec du chargement des dirigeants dans l’administration:', error);
        });
    };
})();
