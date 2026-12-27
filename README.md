# Académie FADY Football — Site Web & Plateforme de Gestion

Plateforme web complète pour l’**Académie FADY Football** (Labé, Guinée) : vitrine publique, boutique e-commerce avec paiement électronique adapté à la Guinée, actualités & calendrier dynamiques, galerie médias/direct, et espace membre par rôle (Joueur / Entraîneur / Administrateur).

## Fonctionnalités principales

- **Vitrine & navigation responsive** : accueil, académie, histoire, staff technique, dirigeants, services, programmes, équipes, entraînements, galerie (photos, vidéos, matchs, séances, direct) et contact.
- **Étoiles de trophées dynamiques** : le nombre d’étoiles affichées au-dessus du logo sur **tout le site** (navbar, pied de page, connexion, inscription, espace membre) représente les trophées remportés et se règle depuis **Mon espace → Gestion Club**.
- **Authentification sécurisée** : inscription joueur avec validation de robustesse en direct (12 caractères min., majuscule, minuscule, chiffre, symbole) et confirmation, sessions SQLite de 12 h, protection XSS et contrôle d’accès par rôle.
- **Boutique officielle & commandes** :
  - 60 articles répartis dans 6 catégories (`Tenues & Crampons`, `Gardien`, `Ballons`, `Entraînement`, `Terrain`, `Accessoires`), chacun doté de son visuel local dédié dans `images/produits/` + catalogue de secours hors ligne (`js/catalog-fallback.js`).
  - Panier latéral persistant, sélection des tailles, contrôle atomique des stocks côté serveur, retrait gratuit ou livraison à Labé (avec GPS optionnel), et suivi de commande (`CMD-YYYY-XXXX` + téléphone).
  - Moyens de paiement électroniques adaptés à la Guinée : **Orange Money Guinée**, **MTN Mobile Money (MoMo)**, **PayCard Guinée**, **Carte bancaire (Visa/Mastercard via lien sécurisé)**, **Virement bancaire** et **Espèces (GNF)** — *aucun code PIN, CVV ni numéro de carte bancaire n’est collecté sur le site*.
  - Console administrateur **Boutique & Commandes** : KPIs, ajout/modification/masquage/suppression (ou archivage), ajustement rapide du stock, **téléversement/suppression de photos produits** (`uploads/products/`), suivi des paiements et livraisons, et réintégration automatique du stock sur annulation.
- **Actualités & calendrier des matchs** :
  - Flux éditorial complet (**Brouillon → Prévisualisation → Publication → Archivage / Restauration**), article **À la une**, téléversement d’image vérifié (`uploads/news/`), catégorie, auteur, date et gestion du calendrier des matchs (score, statut `Programmé` / `Terminé` / `Reporté`) depuis **Mon espace → Actualités & Matchs**.
  - Recherche dynamique (`?q=...`), bandeau À la une et filtre par catégorie sur `html/actualites.html`, et affichage des 3 dernières annonces sur la page d’accueil.
- **Abonnements & notifications (style grand club)** :
  - Bandeau d’abonnement avec choix de thématiques (`Actualités`, `Matchs`, `Détections`, `Boutique`) et consentement explicite sur l’accueil, Actualités et Boutique.
  - Page dédiée **Centre d’abonnements & alertes** (`html/abonnements.html`) permettant de gérer ses préférences par jeton ou de se désabonner immédiatement en un clic.
  - Cloche de notifications en direct dans la barre de navigation sur tout le site (compteur non lu, « Tout lire »).
  - Console administrateur **Abonnements & Alertes** : KPIs, diffusion de notifications ciblées par thématique, liste filtrable et export CSV sécurisé.
- **Cotisations & reçus** : déclaration hors ligne des cotisations par période, validation administrative et génération de reçus numérotés.
- **Historique membre** : onglet **Mes Commandes** pour consulter ses achats boutique, paiements et livraisons.

## Architecture du projet

```text
Academie/
├── index.html                    # Page d’accueil
├── server.js                     # Serveur Express + API REST + SQLite
├── css/styles.css                # Feuille de styles responsive
├── js/
│   ├── script.js                 # Navigation, auth, étoiles dynamiques, alertes
│   ├── shop.js                   # Boutique, panier, checkout Guinée, suivi commande
│   ├── shop-admin.js             # Administration produits, photos, stocks & commandes
│   ├── news.js                   # Actualités publiques, recherche ?q= & calendrier
│   ├── news-admin.js             # Administration actualités, matchs & commandes membre
│   ├── directors.js              # Affichage public des dirigeants
│   ├── directors-admin.js        # Administration des dirigeants
│   ├── teams-admin.js            # Photos d’entraîneurs des équipes
│   ├── settings-admin.js         # Réglage des étoiles / trophées du club
│   ├── subscriptions.js          # Bandeau newsletter, cloche live & désabonnement
│   ├── subscriptions-admin.js    # Console admin abonnés, alertes & export CSV
│   └── catalog-fallback.js       # Catalogue de secours hors ligne (60 produits)
├── lib/
│   ├── security.js               # Helmet + CSP, CORS, rate-limit, validations
│   ├── backups.js                # Sauvegardes SQLite vérifiées (integrity_check)
│   ├── shop-orders.js            # Routes commandes, stocks & paiements Guinée
│   ├── news.js                   # Routes actualités & calendrier des matchs
│   └── subscriptions.js          # Routes abonnements, préférences & notifications
├── migrations/                   # 14 migrations SQLite versionnées & transactionnelles
├── data/catalog-seed.json        # Données initiales des 60 produits
├── html/                         # Pages secondaires & dashboard
├── images/                       # Logo, visuels généraux, SVG dirigeants & 60 produits
├── uploads/                      # Fichiers téléversés (gallery, directors, coaches, products)
├── test/                         # Tests automatisés (API, persistance, sécurité)
├── Dockerfile & docker-compose.yml
└── .github/workflows/tests.yml
```

## Démarrage local

```powershell
$env:ADMIN_BOOTSTRAP_PASSWORD = "choisir-un-secret-de-16-caracteres-minimum"
npm install
npm start
```

Ouvrez ensuite **http://localhost:3000** (et connectez-vous avec `admin@academiefady.com` et le mot de passe défini dans `ADMIN_BOOTSTRAP_PASSWORD`).

> En production, `NODE_ENV=production`, `ADMIN_BOOTSTRAP_PASSWORD` (16 caractères min.) et `CORS_ALLOWED_ORIGINS` sont obligatoires. Consultez `.env.example` et `docker-compose.yml` pour le déploiement avec volume persistant (`/data`).

## Sécurité

- **Helmet + Content Security Policy (CSP)** configurés dans `lib/security.js`.
- **Rate-limiting** : 10 tentatives de connexion / 15 min et 30 écritures publiques / 15 min.
- **Sessions persistantes** en SQLite (`auth_sessions`, expiration 12 h, révocation à la déconnexion).
- **Mots de passe hachés** (`bcryptjs`), politique forte (12+ caractères, majuscule, minuscule, chiffre, symbole).
- **Uploads vérifiés** par type MIME, taille maximale et signature binaire (JPG, PNG, WebP).
- **Transactions SQLite atomiques** pour les commandes boutique, stocks et migrations.
- **Sauvegardes en ligne** automatiques au démarrage puis toutes les 24 h avec vérification `PRAGMA integrity_check` et rétention de 30 jours.

## Tests automatisés

```powershell
node --test --test-concurrency=1
```

(ou `npm test` dans un terminal autorisant `npm.ps1`). Les suites couvrent l’API (auth, rôles, boutique, paiements Guinée, upload photo, étoiles, dirigeants, actualités & matchs), les migrations SQLite, les sauvegardes et les validations de sécurité.

---

**Académie FADY Football** · Labé, Guinée · © 2026
