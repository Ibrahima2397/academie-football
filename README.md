# Académie Elite Football - Site Web

Un site web moderne et professionnel pour l'Académie Elite Football, conçu pour présenter les programmes, les équipes, les entraînements et permettre aux visiteurs de prendre contact.

## 🌟 Caractéristiques

- **Design Moderne et Responsif**: Interface élégante qui s'adapte à tous les appareils (mobiles, tablettes, ordinateurs)
- **Navigation Fluide**: Menu hamburger mobile et navigation smooth scroll
- **Sections Complètes**:
  - Accueil avec appel à l'action
  - Programmes de formation (Enfants, Jeunes, Élite)
  - Présentation des équipes
  - Calendrier des entraînements
  - Formulaire de contact
- **Animations**: Effets visuels attrayants au scroll et au hover
- **Formulaire de Contact**: Gestion complète avec validation

## 📁 Structure des Fichiers

```
Academie/
├── index.html      # Page principale (HTML)
├── styles.css      # Feuille de styles (CSS)
├── script.js       # Interactions dynamiques (JavaScript)
└── README.md       # Documentation
```

## 🎨 Couleurs et Style

- **Couleur Primaire**: Bleu foncé (#1e3a8a)
- **Couleur Secondaire**: Rouge (#dc2626)
- **Couleur d'Accent**: Or (#f59e0b)
- **Font**: Segoe UI, Tahoma, Geneva, Verdana, sans-serif

## 🚀 Comment Utiliser

1. **Ouvrir le site**: Double-cliquez sur `index.html` ou ouvrez-le dans votre navigateur
2. **Navigation**: Utilisez le menu pour naviguer vers les différentes sections
3. **Formulaire**: Remplissez le formulaire de contact pour les demandes de renseignements
4. **Responsive**: Vérifiez le site sur mobile en utilisant la vue responsive de votre navigateur

## 📱 Responsive Design

Le site est complètement responsive et fonctionne sur:
- **Desktop**: Résolution complète
- **Tablette**: Optimisé pour 768px et plus
- **Mobile**: Optimisé pour 480px et plus avec menu hamburger

## ⚙️ Fonctionnalités JavaScript

1. **Menu Hamburger**: Affiche/cache le menu sur mobile
2. **Smooth Scroll**: Défilement fluide vers les sections
3. **Formulaire de Contact**: Validation et affichage de messages de confirmation
4. **Navigation Active**: Surligne le lien actif au scroll
5. **Animations au Scroll**: Les cartes s'animent en arrivant en vue

## 🖼️ Galerie, publications et direct

- Les onglets **Tout**, **Photos**, **Vidéos**, **Matchs**, **Entraînements** et **Direct** ouvrent chacun leur page dédiée.
- Après connexion, un administrateur peut publier des images JPG, PNG ou WebP (12 Mo maximum) et des vidéos MP4 ou WebM (100 Mo maximum), puis les classer par type et catégorie. Le formulaire exige la confirmation que les autorisations nécessaires, notamment parentales pour les mineurs, ont été vérifiées. Les médias publiés sont visibles publiquement et peuvent être supprimés par un administrateur.
- Les fichiers de la galerie ne sont pas servis directement depuis le dossier de stockage : l’API et les URL de fichiers ne livrent que les médias marqués comme approuvés. Lors de la migration, les médias déjà enregistrés restent masqués par défaut; vérifiez leurs autorisations avant de les republier.
- Pour lancer le direct sur le site, démarrez d’abord la diffusion sur YouTube ou Facebook, puis indiquez son titre et son lien dans la page **Direct**. Le bouton d’arrêt retire l’intégration du site ; il n’arrête pas la diffusion sur la plateforme.
- Les fichiers sont stockés sur le serveur dans `uploads/gallery/` par défaut, et leurs informations dans `academie.db`. En hébergement, configurez un volume persistant pour ces deux emplacements.

### Démarrer le serveur

Le site et sa galerie dynamique doivent être servis par le backend Express (et non ouverts directement depuis GitHub Pages ou `file://`) :

```powershell
$env:ADMIN_BOOTSTRAP_PASSWORD = "choisir-un-secret-de-16-caracteres-minimum"
npm install
npm start
```

Connectez-vous avec `admin@academiefady.com` et le mot de passe défini dans `ADMIN_BOOTSTRAP_PASSWORD`. Ne publiez jamais ce secret dans le dépôt. Si le site et l’API sont hébergés sur des origines différentes, définissez `window.ACADEMIE_API_URL` avant le chargement de `js/script.js` et configurez CORS pour l’origine du site.

Le serveur ne publie que les pages et ressources du site (`index.html`, `html/`, `css/`, `js/`, `images/`) ainsi que les médias de galerie prévus à cet effet ; il ne rend pas le reste du dossier du projet accessible par HTTP.

Après connexion, le serveur délivre à chaque utilisateur un jeton de session temporaire (12 heures), conservé dans l’onglet du navigateur et vérifié par l’API. Les sessions sont stockées dans SQLite : elles survivent au redémarrage du serveur, expirent après 12 heures et sont révoquées à la déconnexion. Les routes de profil, d’entraîneur et d’administration exigent une session valide ; les droits administrateur sont contrôlés côté serveur. L’inscription publique crée toujours un compte joueur ; elle ne permet pas de choisir le rôle administrateur.

### Accès selon le rôle

- **Visiteur** : consulte les contenus publics (dirigeants, galerie publiée, équipes, catégories et informations éditoriales) et peut envoyer un message ou créer un compte joueur. Il ne peut pas consulter les profils, les rosters ou les fonctions d’administration.
- **Membre** (`player` ou `parent`) : consulte et met à jour son propre profil. Il ne peut pas consulter le roster d’un entraîneur ni appeler les routes d’administration.
- **Entraîneur** (`coach`) : consulte et met à jour son profil d’entraîneur et le roster associé à son compte. Les routes d’administration lui sont refusées.
- **Administrateur** (`admin`) : gère les inscriptions, messages, équipes, entraînements et publications de la galerie. Les autorisations sont vérifiées par l’API à chaque requête, même si un utilisateur appelle directement une URL.

### Publication et fonctionnalités affichées

- Les profils individuels des joueurs ne sont pas affichés publiquement. Toute future publication d’informations ou d’images de joueurs, en particulier de mineurs, nécessite d’abord la vérification des autorisations applicables.
- Les actualités et le calendrier sont des contenus éditoriaux statiques. Ils ne sont ni publiés depuis l’administration ni diffusés en temps réel; contactez l’académie pour confirmer une information ou une date.
- La boutique est un catalogue indicatif. Les articles, marques, descriptions, prix et disponibilités doivent être confirmés auprès de l’académie. Le bouton prépare un e-mail; le site n’enregistre aucune commande et ne traite aucun paiement.
- Les cotisations de l’académie utilisent un processus hors ligne : après approbation de l’inscription, le membre déclare le mois, le mode et éventuellement la référence d’un paiement déjà effectué. Le montant est calculé par le serveur depuis le tarif de la catégorie. Un reçu numéroté n’est émis qu’après vérification et confirmation par un administrateur; un refus doit inclure son motif.
- Les membres voient leur historique et peuvent imprimer leurs reçus confirmés depuis **Mon espace → Mon Inscription**. Les administrateurs traitent les demandes dans **Mon espace → Paiements**. Les décisions sont définitives; une période ne peut avoir qu’une demande en attente ou un paiement confirmé, tandis qu’une demande refusée peut être soumise à nouveau.
- Ce flux ne collecte pas de données de carte, de code PIN ou d’identifiants Mobile Money et ne confirme pas automatiquement les transactions. Le reçu correspond à la confirmation administrative, pas à une preuve émise par un prestataire financier.

En production, définissez `NODE_ENV=production` et fournissez `ADMIN_BOOTSTRAP_PASSWORD` (au moins 16 caractères). Le serveur refuse de démarrer en mode production sans ce secret, ne crée pas les comptes et données de démonstration des entraîneurs, et configure le compte `admin@academiefady.com` avec ce mot de passe. Au démarrage, tout mot de passe existant exactement égal à un ancien mot de passe de démonstration (`coach` ou `admin`) est remplacé par un secret aléatoire inconnu : ces anciens identifiants ne permettent donc plus de se connecter. Une réinitialisation sécurisée sera nécessaire pour rendre à nouveau accessible tout compte réel qui utilisait l’un de ces mots de passe. Gardez le secret d’amorçage dans la configuration privée de l’hébergeur, jamais dans le dépôt.

## Préservation des données et déploiement

- Les évolutions du schéma et les normalisations de données historiques sont suivies dans `schema_migrations`. Les migrations sont transactionnelles; en cas d’échec, le serveur refuse de démarrer.
- Les données existantes sont conservées lors des migrations. Les médias déjà présents dans la galerie restent non approuvés par défaut.
- Une sauvegarde SQLite en ligne, vérifiée par `PRAGMA integrity_check`, est créée au démarrage puis toutes les 24 heures par défaut. Les sauvegardes de plus de 30 jours sont supprimées automatiquement.
- Les sauvegardes sont stockées dans `ACADEMIE_BACKUP_DIR`. Conservez ce dossier sur un stockage persistant; une copie sur le même volume que la base protège contre les erreurs logiques, mais pas contre la perte du volume. Pour une reprise après sinistre, répliquez aussi les sauvegardes hors du serveur.
- Les chemins de la base (`ACADEMIE_DB_PATH`), des médias (`GALLERY_UPLOAD_DIR`) et des sauvegardes doivent tous pointer vers des stockages persistants en production.

Pour lancer le serveur localement, configurez les variables d’environnement dans votre terminal ou votre environnement d’exécution avant `npm start`. Docker Compose charge automatiquement les valeurs du fichier `.env`; `.env.example` sert de modèle, pas de fichier de secrets.

### Déploiement Docker avec volume persistant

1. Copiez `.env.example` vers `.env` et définissez un secret administrateur réel ainsi que le domaine public dans `CORS_ALLOWED_ORIGINS`.
2. Lancez `docker compose up --build -d`.
3. Vérifiez l’état avec `docker compose ps` et les journaux avec `docker compose logs -f academie`.

Le service monte le volume Docker `academie-data` dans `/data`, qui contient la base, les fichiers de galerie et les sauvegardes automatiques. Ne supprimez pas ce volume lors d’une mise à jour de l’application. Le port publié doit être placé derrière un reverse proxy HTTPS en production. Sauvegardez également le volume ou répliquez les fichiers de sauvegarde hors site.

Pour restaurer, arrêtez le service, vérifiez la sauvegarde choisie, remplacez le fichier de base dans le stockage persistant, puis redémarrez. Restaurez en même temps les fichiers de galerie correspondants si vous devez conserver les médias.

## Sécurité du backend

La configuration HTTP et les validations partagées sont isolées dans [lib/security.js](lib/security.js).

- Les tentatives de connexion sont limitées à 10 essais par adresse IP toutes les 15 minutes.
- Les demandes publiques d’inscription et de contact sont limitées à 30 requêtes par adresse IP toutes les 15 minutes.
- Les en-têtes HTTP sont protégés par Helmet.
- Les sessions sont conservées dans SQLite dans la table `auth_sessions`; elles expirent après 12 heures et sont supprimées lors de la déconnexion.
- Les nouvelles inscriptions exigent un mot de passe de 12 caractères minimum contenant une majuscule, une minuscule, un chiffre et un symbole.
- Les champs texte, adresses email, profils, statuts d’inscription et URLs du catalogue sont validés côté serveur.
- Les fichiers de galerie sont vérifiés à la fois par leur type MIME, leur taille et leur signature binaire.
- Les origines autorisées doivent être configurées explicitement en production.

Variables recommandées :

```env
NODE_ENV=production
PORT=3000
ADMIN_BOOTSTRAP_PASSWORD=un-secret-de-16-caracteres-minimum
CORS_ALLOWED_ORIGINS=https://academie.example.com
ACADEMIE_DB_PATH=/var/lib/academie/academie.db
GALLERY_UPLOAD_DIR=/var/lib/academie/uploads/gallery
ACADEMIE_BACKUP_DIR=/var/lib/academie/backups
ACADEMIE_BACKUP_INTERVAL_HOURS=24
ACADEMIE_BACKUP_RETENTION_DAYS=30
```

Plusieurs origines CORS peuvent être séparées par des virgules.

Pour placer la base et les médias sur un volume persistant différent, définissez `ACADEMIE_DB_PATH` et `GALLERY_UPLOAD_DIR` avant `npm start`.

Le calendrier public présente toujours les jours du lundi au dimanche et conserve un aperçu des créneaux de la capture si le serveur est indisponible. Les administrateurs peuvent activer ou désactiver chaque jour dans **Mon espace → Administration du Club** ; l’ajout d’un créneau active aussi automatiquement le jour choisi. Les entraînements utilisent les terrains **Grand Stade Régional de Labé**, **Terrain de Tata** et **Terrain de Fadi**. Le lien Google Maps de chaque créneau ouvre l’itinéraire vers le terrain sélectionné, depuis la position de départ choisie dans Maps.

## 🔧 Personalisation

Vous pouvez facilement modifier:
- **Logo**: Changez le contenu du `.logo h1`
- **Couleurs**: Modifiez les variables CSS dans `:root`
- **Contenu**: Éditez les textes et les informations de contact
- **Images**: Ajoutez des images en remplaçant les emojis
- **Catégories sportives**: Gérez les catégories depuis l'administration
- **Horaires**: Modifiez le calendrier des entraînements

## 📧 Contact

Pour modifier les informations de contact:
1. Éditez la section "Contact" dans `index.html`
2. Mettez à jour l'adresse, le téléphone et l'email
3. Modifiez le lien du formulaire pour pointer vers un vrai service d'email si nécessaire

## 📝 Notes

- Le formulaire de contact affiche actuellement une alerte de confirmation (vous pouvez l'intégrer à un service backend)
- Pour un vrai formulaire, intégrez un service comme Formspree, EmailJS ou créez un backend
- Les images/photos peuvent être ajoutées pour améliorer l'apparence

## 🌐 Déploiement

Pour déployer le site:
1. Uploadez les trois fichiers sur un serveur web
2. Assurez-vous qu'`index.html` est la page par défaut
3. Testez tous les liens et le formulaire

## 📞 Support

Pour toute question ou modification, éditez directement les fichiers HTML, CSS et JavaScript selon vos besoins.

---

**Créé le**: 10 Décembre 2025  
**Version**: 1.0  
**Académie Elite Football** ⚽
