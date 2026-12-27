const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const supertest = require('supertest');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'academie-test-'));
const databasePath = path.join(temporaryDirectory, 'academie.db');
const galleryDirectory = path.join(temporaryDirectory, 'gallery');
const directorDirectory = path.join(temporaryDirectory, 'directors');
const coachDirectory = path.join(temporaryDirectory, 'coaches');
const productDirectory = path.join(temporaryDirectory, 'products');
const newsDirectory = path.join(temporaryDirectory, 'news');

process.env.NODE_ENV = 'test';
process.env.ACADEMIE_DB_PATH = databasePath;
process.env.GALLERY_UPLOAD_DIR = galleryDirectory;
process.env.DIRECTOR_UPLOAD_DIR = directorDirectory;
process.env.COACH_UPLOAD_DIR = coachDirectory;
process.env.PRODUCT_UPLOAD_DIR = productDirectory;
process.env.NEWS_UPLOAD_DIR = newsDirectory;
process.env.ADMIN_BOOTSTRAP_PASSWORD = 'ProfessionalTest123!';

const { app, db, databaseReady, closeDatabase } = require('../server');
const request = supertest(app);

async function waitForDatabase() {
    for (let attempt = 0; attempt < 100; attempt += 1) {
        const ready = await new Promise((resolve) => {
            db.get('SELECT 1 FROM sqlite_master WHERE type = ?', ['table'], (error, row) => {
                resolve(!error && Boolean(row));
            });
        });
        if (ready) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('La base de test n’a pas fini son initialisation.');
}

async function login(email, password) {
    const response = await request.post('/api/login').send({ email, password });
    assert.equal(response.status, 200);
    return response.body.token;
}

test.before(async () => {
    await databaseReady;
    await waitForDatabase();
});

test.after(async () => {
    await closeDatabase();
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
});

test('démarre avec les données publiques essentielles', async () => {
    const root = await request.get('/');
    assert.equal(root.status, 200);
    assert.ok(root.headers['x-content-type-options']);
    assert.ok(root.headers['content-security-policy']);
    assert.match(root.headers['content-security-policy'], /default-src 'self'/);
    assert.match(root.headers['content-security-policy'], /object-src 'none'/);
    assert.equal(root.headers['x-powered-by'], undefined);

    const deniedOrigin = await request
        .get('/api/categories')
        .set('Origin', 'https://site-inconnu.example');
    assert.equal(deniedOrigin.status, 403);

    const allowedOrigin = await request
        .get('/api/categories')
        .set('Origin', 'http://localhost:3000');
    assert.equal(allowedOrigin.status, 200);
    assert.equal(allowedOrigin.headers['access-control-allow-origin'], 'http://localhost:3000');

    const categories = await request.get('/api/categories');
    assert.equal(categories.status, 200);
    assert.ok(categories.body.length >= 3);
    assert.ok(categories.body.every((category) => category.currency === 'GNF'));

    const products = await request.get('/api/products');
    assert.equal(products.status, 200);
    assert.ok(Array.isArray(products.body));

    const teams = await request.get('/api/teams');
    assert.equal(teams.status, 200);
    assert.equal(teams.body.find((team) => team.id === 1).name, 'U10-U12');
    assert.equal(teams.body.find((team) => team.id === 1).coach_photo_url, null);

    const firstCategory = categories.body.find((category) => category.id === 1);
    assert.equal(firstCategory.name, 'U10-U12');
    const youthCategory = categories.body.find((category) => category.id === 2);
    assert.equal(youthCategory.name, 'U13-U15');
    const veteransCategory = categories.body.find((category) => category.id === 3);
    assert.equal(veteransCategory.name, 'Les Vétérans de Fady');
});

test('authentifie un administrateur et refuse les utilisateurs sans droit', async () => {
    const invalid = await request.post('/api/login').send({
        email: 'admin@academiefady.com',
        password: 'incorrect'
    });
    assert.equal(invalid.status, 400);

    const weakPassword = await request.post('/api/register').send({
        fullname: 'Compte Faible',
        email: 'faible@example.com',
        password: '12345678'
    });
    assert.equal(weakPassword.status, 400);

    const adminToken = await login('admin@academiefady.com', 'ProfessionalTest123!');

    const storedSession = await new Promise((resolve, reject) => {
        db.get('SELECT token, expires_at FROM auth_sessions WHERE token = ?', [adminToken], (error, row) => {
            if (error) reject(error);
            else resolve(row);
        });
    });
    assert.ok(storedSession);
    assert.ok(storedSession.expires_at > Date.now());

    const session = await request
        .get('/api/session')
        .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(session.status, 200);
    assert.equal(session.body.role, 'admin');

    const registration = await request.post('/api/register').send({
        fullname: 'Joueur Test',
        email: 'joueur.test@example.com',
        password: 'MotDePasseTest123!'
    });
    assert.equal(registration.status, 201);

    const playerToken = await login('joueur.test@example.com', 'MotDePasseTest123!');
    const denied = await request
        .get('/api/admin/products')
        .set('Authorization', `Bearer ${playerToken}`);
    assert.equal(denied.status, 403);

    const forbiddenPhotoUpload = await request
        .post('/api/admin/teams/1/coach-photo')
        .set('Authorization', `Bearer ${playerToken}`)
        .attach('photo', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
            filename: 'coach.png',
            contentType: 'image/png'
        });
    assert.equal(forbiddenPhotoUpload.status, 403);

    const invalidImage = await request
        .post('/api/admin/teams/1/coach-photo')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('photo', Buffer.from('not an image'), {
            filename: 'coach.png',
            contentType: 'image/png'
        });
    assert.equal(invalidImage.status, 400);

    const imageBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const uploaded = await request
        .post('/api/admin/teams/1/coach-photo')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('photo', imageBytes, { filename: 'coach.png', contentType: 'image/png' });
    assert.equal(uploaded.status, 200);
    assert.match(uploaded.body.photo_url, /^\/uploads\/coaches\/[a-f0-9]{36}\.png$/);

    const teamsWithPhoto = await request.get('/api/teams');
    assert.equal(teamsWithPhoto.body.find((team) => team.id === 1).coach_photo_url, uploaded.body.photo_url);
    const publicPhoto = await request.get(uploaded.body.photo_url);
    assert.equal(publicPhoto.status, 200);
    assert.deepEqual(publicPhoto.body, imageBytes);

    const removed = await request
        .delete('/api/admin/teams/1/coach-photo')
        .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(removed.status, 200);
    const teamsWithoutPhoto = await request.get('/api/teams');
    assert.equal(teamsWithoutPhoto.body.find((team) => team.id === 1).coach_photo_url, null);

    const logout = await request
        .post('/api/logout')
        .set('Authorization', `Bearer ${playerToken}`);
    assert.equal(logout.status, 200);

    const revoked = await request
        .get('/api/profile')
        .set('Authorization', `Bearer ${playerToken}`);
    assert.equal(revoked.status, 401);
});

test('crée une inscription joueur et expose son profil', async () => {
    const playerToken = await login('joueur.test@example.com', 'MotDePasseTest123!');

    const profile = await request
        .post('/api/profile')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
            firstname: 'Joueur',
            lastname: 'Test',
            birth_date: '2012-05-10',
            position: 'Milieu',
            category_id: 1
        });
    assert.equal(profile.status, 201);

    const details = await request
        .get('/api/profile')
        .set('Authorization', `Bearer ${playerToken}`);
    assert.equal(details.status, 200);
    assert.equal(details.body.player.category_name, 'U10-U12');
    assert.equal(details.body.player.inscription_status, 'en_attente');

    const period = new Date().toISOString().slice(0, 7);
    const prematurePayment = await request
        .post('/api/payments')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ period_month: period, method: 'cash' });
    assert.equal(prematurePayment.status, 409);

    const adminToken = await login('admin@academiefady.com', 'ProfessionalTest123!');
    const approved = await request
        .put(`/api/admin/inscriptions/${details.body.player.inscription_id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'approuvé' });
    assert.equal(approved.status, 200);

    const paymentRequest = await request
        .post('/api/payments')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
            period_month: period,
            method: 'mobile_money',
            reference: 'TX-TEST-2026',
            amount_gnf: 1
        });
    assert.equal(paymentRequest.status, 201);
    assert.equal(paymentRequest.body.amount_gnf, 50);

    const duplicatePayment = await request
        .post('/api/payments')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ period_month: period, method: 'cash' });
    assert.equal(duplicatePayment.status, 409);

    const hiddenReceipt = await request
        .get(`/api/payments/${paymentRequest.body.paymentId}/receipt`)
        .set('Authorization', `Bearer ${playerToken}`);
    assert.equal(hiddenReceipt.status, 404);

    const adminPayments = await request
        .get('/api/admin/payments')
        .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminPayments.status, 200);
    assert.equal(adminPayments.body[0].status, 'pending');

    const missingRejectionReason = await request
        .put(`/api/admin/payments/${paymentRequest.body.paymentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'rejected' });
    assert.equal(missingRejectionReason.status, 400);

    const approvedPayment = await request
        .put(`/api/admin/payments/${paymentRequest.body.paymentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'paid' });
    assert.equal(approvedPayment.status, 200);
    assert.match(approvedPayment.body.receipt_number, /^AF-\d{4}-\d{6}$/);

    const receipt = await request
        .get(`/api/payments/${paymentRequest.body.paymentId}/receipt`)
        .set('Authorization', `Bearer ${playerToken}`);
    assert.equal(receipt.status, 200);
    assert.equal(receipt.body.amount_gnf, 50);
    assert.equal(receipt.body.reference, 'TX-TEST-2026');
    assert.equal(receipt.headers['cache-control'], 'no-store');

    const alreadyPaidPeriod = await request
        .post('/api/payments')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ period_month: period, method: 'cash' });
    assert.equal(alreadyPaidPeriod.status, 409);

    const repeatedDecision = await request
        .put(`/api/admin/payments/${paymentRequest.body.paymentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'rejected', review_note: 'Déjà traité' });
    assert.equal(repeatedDecision.status, 409);

    const previousDate = new Date();
    previousDate.setUTCMonth(previousDate.getUTCMonth() - 1);
    const rejectedRequest = await request
        .post('/api/payments')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({
            period_month: previousDate.toISOString().slice(0, 7),
            method: 'cash'
        });
    assert.equal(rejectedRequest.status, 201);

    const rejectedPayment = await request
        .put(`/api/admin/payments/${rejectedRequest.body.paymentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'rejected', review_note: 'Référence non vérifiable' });
    assert.equal(rejectedPayment.status, 200);

    const rejectedReceipt = await request
        .get(`/api/payments/${rejectedRequest.body.paymentId}/receipt`)
        .set('Authorization', `Bearer ${playerToken}`);
    assert.equal(rejectedReceipt.status, 404);

    const unauthorizedAdminView = await request
        .get('/api/admin/payments')
        .set('Authorization', `Bearer ${playerToken}`);
    assert.equal(unauthorizedAdminView.status, 403);
});

test('gère le catalogue comme administrateur puis le publie', async () => {
    const adminToken = await login('admin@academiefady.com', 'ProfessionalTest123!');

    const created = await request
        .post('/api/admin/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
            name: 'Maillot professionnel test',
            description: 'Article créé par les tests automatisés.',
            brand: 'Academie',
            category: 'equipements-joueur',
            price_gnf: 250000,
            image_url: 'https://example.com/maillot.jpg'
        });
    assert.equal(created.status, 201);

    const publicProducts = await request.get('/api/products');
    assert.equal(publicProducts.status, 200);
    assert.ok(publicProducts.body.some((product) => product.name === 'Maillot professionnel test'));

    const invalid = await request
        .post('/api/admin/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
            name: 'Article invalide',
            category: 'categorie-inconnue',
            price_gnf: 100
        });
    assert.equal(invalid.status, 400);
});

test('protège la galerie publique et les actions d’administration', async () => {
    const media = await request.get('/api/gallery/media');
    assert.equal(media.status, 200);
    assert.ok(Array.isArray(media.body));

    const live = await request.get('/api/gallery/live');
    assert.equal(live.status, 200);

    const playerToken = await login('joueur.test@example.com', 'MotDePasseTest123!');
    const deniedUpload = await request
        .post('/api/admin/gallery/media')
        .set('Authorization', `Bearer ${playerToken}`)
        .field('title', 'Publication interdite')
        .field('type', 'photo')
        .field('category', 'other')
        .field('consent_confirmed', 'true');
    assert.equal(deniedUpload.status, 403);

    const invalidType = await request.get('/api/gallery/media?type=pdf');
    assert.equal(invalidType.status, 400);

    const adminToken = await login('admin@academiefady.com', 'ProfessionalTest123!');
    const spoofedImage = await request
        .post('/api/admin/gallery/media')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('title', 'Fichier invalide')
        .field('type', 'photo')
        .field('category', 'other')
        .field('consent_confirmed', 'true')
        .attach('media', Buffer.from('pas une vraie image'), {
            filename: 'fake.jpg',
            contentType: 'image/jpeg'
        });
    assert.equal(spoofedImage.status, 400);
});

test('permet uniquement à l’administrateur de gérer les profils des dirigeants', async () => {
    const publicDirectors = await request.get('/api/directors');
    assert.equal(publicDirectors.status, 200);
    assert.equal(publicDirectors.body.length, 5);
    assert.ok(publicDirectors.body.every((director) => director.role && director.photo_url));

    const unauthenticated = await request
        .post('/api/admin/directors')
        .field('fullname', 'Aminata Diallo')
        .field('role', 'Secrétaire')
        .attach('photo', Buffer.from([0xff, 0xd8, 0xff]), {
            filename: 'portrait.jpg',
            contentType: 'image/jpeg'
        });
    assert.equal(unauthenticated.status, 401);

    const playerToken = await login('joueur.test@example.com', 'MotDePasseTest123!');
    const forbidden = await request
        .post('/api/admin/directors')
        .set('Authorization', `Bearer ${playerToken}`)
        .field('fullname', 'Aminata Diallo')
        .field('role', 'Secrétaire')
        .attach('photo', Buffer.from([0xff, 0xd8, 0xff]), {
            filename: 'portrait.jpg',
            contentType: 'image/jpeg'
        });
    assert.equal(forbidden.status, 403);

    const adminToken = await login('admin@academiefady.com', 'ProfessionalTest123!');
    const invalidPhoto = await request
        .post('/api/admin/directors')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('fullname', 'Aminata Diallo')
        .field('role', 'Secrétaire')
        .attach('photo', Buffer.from('pas une image'), {
            filename: 'portrait.jpg',
            contentType: 'image/jpeg'
        });
    assert.equal(invalidPhoto.status, 400);

    const created = await request
        .post('/api/admin/directors')
        .set('Authorization', `Bearer ${adminToken}`)
        .field('fullname', 'Aminata Diallo')
        .field('role', 'Secrétaire générale')
        .field('bio', 'Expérience dans la gestion administrative du club.')
        .attach('photo', Buffer.from([0xff, 0xd8, 0xff]), {
            filename: 'portrait.jpg',
            contentType: 'image/jpeg'
        });
    assert.equal(created.status, 201);
    assert.equal(created.body.director.fullname, 'Aminata Diallo');
    assert.equal(created.body.director.role, 'Secrétaire générale');
    assert.match(created.body.director.photo_url, /^\/uploads\/directors\/[a-f0-9]{36}\.jpg$/);

    const uploadedPhoto = await request.get(created.body.director.photo_url);
    assert.equal(uploadedPhoto.status, 200);
    assert.equal(uploadedPhoto.headers['content-type'], 'image/jpeg');

    const invalidUpdate = await request
        .put(`/api/admin/directors/${created.body.director.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .field('fullname', '<script>alert(1)</script>')
        .field('role', 'Secrétaire générale')
        .field('bio', 'Parcours');
    assert.equal(invalidUpdate.status, 400);

    const updated = await request
        .put(`/api/admin/directors/${created.body.director.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .field('fullname', 'Aminata Diallo')
        .field('role', 'Directrice administrative')
        .field('bio', 'Parcours mis à jour.');
    assert.equal(updated.status, 200);
    assert.equal(updated.body.director.role, 'Directrice administrative');
    assert.equal(updated.body.director.photo_url, created.body.director.photo_url);

    const updatedPhoto = await request
        .put(`/api/admin/directors/${created.body.director.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .field('fullname', 'Aminata Diallo')
        .field('role', 'Directrice administrative')
        .field('bio', 'Parcours mis à jour.')
        .attach('photo', Buffer.from([0xff, 0xd8, 0xff, 0x00]), {
            filename: 'nouveau-portrait.jpg',
            contentType: 'image/jpeg'
        });
    assert.equal(updatedPhoto.status, 200);
    assert.notEqual(updatedPhoto.body.director.photo_url, created.body.director.photo_url);
    assert.equal((await request.get(updatedPhoto.body.director.photo_url)).status, 200);

    const listed = await request.get('/api/directors');
    assert.ok(listed.body.some((director) => director.id === created.body.director.id
        && director.bio === 'Parcours mis à jour.'));

    const deleted = await request
        .delete(`/api/admin/directors/${created.body.director.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(deleted.status, 200);

    const missing = await request
        .put(`/api/admin/directors/${created.body.director.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .field('fullname', 'Aminata Diallo')
        .field('role', 'Directrice')
        .field('bio', '');
    assert.equal(missing.status, 404);
});

test('permet au public de lire les étoiles de trophées et à l’administrateur de les modifier', async () => {
    const initial = await request.get('/api/settings');
    assert.equal(initial.status, 200);
    assert.equal(initial.body.trophy_stars, 2);

    const anonymousUpdate = await request
        .put('/api/admin/settings')
        .send({ trophy_stars: 4 });
    assert.equal(anonymousUpdate.status, 401);

    const sessionForEmail = (email) => new Promise((resolve, reject) => {
        db.get(
            `SELECT s.token FROM auth_sessions s
             JOIN users u ON u.id = s.user_id
             WHERE u.email = ? ORDER BY s.expires_at DESC LIMIT 1`,
            [email],
            (error, row) => error ? reject(error) : resolve(row?.token)
        );
    });

    const playerToken = await sessionForEmail('joueur.test@example.com');
    assert.ok(playerToken);
    const forbiddenUpdate = await request
        .put('/api/admin/settings')
        .set('Authorization', `Bearer ${playerToken}`)
        .send({ trophy_stars: 4 });
    assert.equal(forbiddenUpdate.status, 403);

    const adminToken = await sessionForEmail('admin@academiefady.com');
    assert.ok(adminToken);
    const invalidNegative = await request
        .put('/api/admin/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ trophy_stars: -1 });
    assert.equal(invalidNegative.status, 400);

    const invalidTooHigh = await request
        .put('/api/admin/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ trophy_stars: 51 });
    assert.equal(invalidTooHigh.status, 400);

    const invalidFloat = await request
        .put('/api/admin/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ trophy_stars: 2.5 });
    assert.equal(invalidFloat.status, 400);

    const updated = await request
        .put('/api/admin/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ trophy_stars: 5 });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.trophy_stars, 5);

    const verified = await request.get('/api/settings');
    assert.equal(verified.status, 200);
    assert.equal(verified.body.trophy_stars, 5);

    const reset = await request
        .put('/api/admin/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ trophy_stars: 2 });
    assert.equal(reset.status, 200);
});

test('gère le stock, les commandes boutique, les paiements électroniques Guinée et le suivi', async () => {
    const methodsRes = await request.get('/api/shop/payment-methods');
    assert.equal(methodsRes.status, 200);
    const methodIds = methodsRes.body.methods.map((m) => m.id);
    for (const expected of ['orange_money', 'mtn_momo', 'paycard', 'card', 'bank_transfer', 'cash_on_delivery']) {
        assert.ok(methodIds.includes(expected), `Moyen de paiement manquant: ${expected}`);
    }

    const sessionForEmail = (email) => new Promise((resolve, reject) => {
        db.get(
            `SELECT s.token FROM auth_sessions s
             JOIN users u ON u.id = s.user_id
             WHERE u.email = ? ORDER BY s.expires_at DESC LIMIT 1`,
            [email],
            (error, row) => error ? reject(error) : resolve(row?.token)
        );
    });
    const adminToken = await sessionForEmail('admin@academiefady.com');
    const playerToken = await sessionForEmail('joueur.test@example.com');
    assert.ok(adminToken && playerToken);

    const createdProd = await request
        .post('/api/admin/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
            name: 'Maillot Édition Test',
            brand: 'FADY',
            category: 'equipements-joueur',
            price_gnf: 150000,
            stock_quantity: 5,
            sizes: 'M, L',
            image_url: ''
        });
    assert.equal(createdProd.status, 201);
    const productId = createdProd.body.productId;

    // Refuser un numéro de carte bancaire brut dans payment_reference
    const cardRejected = await request.post('/api/orders').send({
        customer_name: 'Mamadou Diallo',
        customer_phone: '+224620112233',
        delivery_mode: 'pickup',
        payment_method: 'card',
        payment_reference: '4111222233334444',
        items: [{ product_id: productId, size: 'M', quantity: 1 }]
    });
    assert.equal(cardRejected.status, 400);

    // Refuser une quantité supérieure au stock
    const overStock = await request.post('/api/orders').send({
        customer_name: 'Mamadou Diallo',
        customer_phone: '+224620112233',
        delivery_mode: 'pickup',
        payment_method: 'orange_money',
        items: [{ product_id: productId, size: 'M', quantity: 6 }]
    });
    assert.equal(overStock.status, 409);

    // Créer une commande valide Orange Money avec livraison
    const orderRes = await request.post('/api/orders').send({
        customer_name: 'Mamadou Diallo',
        customer_phone: '+224 620 11 22 33',
        delivery_mode: 'delivery',
        delivery_address: 'Quartier Tata, Labé',
        payment_method: 'orange_money',
        payment_reference: 'OM261227-999',
        items: [{ product_id: productId, size: 'L', quantity: 2, price_gnf: 1 }] // prix falsifié ignoré par le serveur
    });
    assert.equal(orderRes.status, 201);
    const order = orderRes.body.order;
    assert.match(order.order_number, /^CMD-\d{4}-\d{4}$/);
    assert.equal(order.subtotal_gnf, 300000);
    assert.equal(order.delivery_fee_gnf, 25000);
    assert.equal(order.total_gnf, 325000);
    assert.equal(order.payment_status, 'en_verification');

    // Vérifier la décrémentation de stock (5 - 2 = 3)
    const afterOrderProd = await new Promise((resolve, reject) => {
        db.get('SELECT stock_quantity FROM products WHERE id = ?', [productId], (err, row) => err ? reject(err) : resolve(row));
    });
    assert.equal(afterOrderProd.stock_quantity, 3);

    // Suivi public avec bon/mauvais téléphone
    const badTrack = await request.get('/api/orders/track').query({
        order_number: order.order_number,
        phone: '600000000'
    });
    assert.equal(badTrack.status, 404);

    const goodTrack = await request.get('/api/orders/track').query({
        order_number: order.order_number,
        phone: '620112233'
    });
    assert.equal(goodTrack.status, 200);
    assert.equal(goodTrack.body.order.order_number, order.order_number);

    // Sécurité admin sur /api/admin/orders
    assert.equal((await request.get('/api/admin/orders')).status, 401);
    assert.equal((await request.get('/api/admin/orders').set('Authorization', `Bearer ${playerToken}`)).status, 403);

    const adminList = await request.get('/api/admin/orders').set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminList.status, 200);
    assert.ok(adminList.body.orders.some((o) => o.id === order.id));

    // Annuler la commande -> le stock revient à 5 une seule fois
    const cancelled = await request
        .put(`/api/admin/orders/${order.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ order_status: 'annulee', payment_status: 'refuse' });
    assert.equal(cancelled.status, 200);

    // Deuxième mise à jour sur commande annulée -> pas de double réintégration
    await request
        .put(`/api/admin/orders/${order.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ order_status: 'annulee', admin_notes: 'Déjà annulée' });

    const restocked = await new Promise((resolve, reject) => {
        db.get('SELECT stock_quantity FROM products WHERE id = ?', [productId], (err, row) => err ? reject(err) : resolve(row));
    });
    assert.equal(restocked.stock_quantity, 5);

    // Upload et suppression de photo produit (strictement admin + signature binaire vérifiée)
    const anonUpload = await request
        .post(`/api/admin/products/${productId}/image`)
        .attach('photo', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
            filename: 'maillot.png',
            contentType: 'image/png'
        });
    assert.equal(anonUpload.status, 401);

    const playerUpload = await request
        .post(`/api/admin/products/${productId}/image`)
        .set('Authorization', `Bearer ${playerToken}`)
        .attach('photo', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
            filename: 'maillot.png',
            contentType: 'image/png'
        });
    assert.equal(playerUpload.status, 403);

    const fakeUpload = await request
        .post(`/api/admin/products/${productId}/image`)
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('photo', Buffer.from('not a real png'), {
            filename: 'fake.png',
            contentType: 'image/png'
        });
    assert.equal(fakeUpload.status, 400);

    const validUpload = await request
        .post(`/api/admin/products/${productId}/image`)
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('photo', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
            filename: 'maillot.png',
            contentType: 'image/png'
        });
    assert.equal(validUpload.status, 200);
    assert.match(validUpload.body.image_url, /^\/uploads\/products\/[a-f0-9]{36}\.png$/);
    assert.equal((await request.get(validUpload.body.image_url)).status, 200);

    const removedImg = await request
        .delete(`/api/admin/products/${productId}/image`)
        .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(removedImg.status, 200);
});

test('gère la publication des actualités, la recherche et le calendrier des matchs', async () => {
    const sessionForEmail = (email) => new Promise((resolve, reject) => {
        db.get(
            `SELECT s.token FROM auth_sessions s
             JOIN users u ON u.id = s.user_id
             WHERE u.email = ? ORDER BY s.expires_at DESC LIMIT 1`,
            [email],
            (error, row) => error ? reject(error) : resolve(row?.token)
        );
    });
    const adminToken = await sessionForEmail('admin@academiefady.com');
    const playerToken = await sessionForEmail('joueur.test@example.com');

    assert.equal((await request.post('/api/admin/news').send({ title: 'Test' })).status, 401);
    assert.equal((await request.post('/api/admin/news').set('Authorization', `Bearer ${playerToken}`).send({ title: 'Test' })).status, 403);

    const createdNews = await request
        .post('/api/admin/news')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
            title: 'Tournoi Régional de Labé 2026',
            category: 'Matchs',
            author_name: 'Direction Sportive',
            summary: 'Nos jeunes U13-U15 participent au grand tournoi de Labé.',
            content: 'Rendez-vous au Grand Stade Régional de Labé dès 8h30.',
            published_at: '2026-12-27',
            status: 'brouillon',
            is_featured: true
        });
    assert.equal(createdNews.status, 201);
    assert.equal(createdNews.body.status, 'brouillon');

    // Un brouillon ne doit pas être visible publiquement
    const draftHidden = await request.get('/api/news').query({ q: 'Labé' });
    assert.equal(draftHidden.status, 200);
    assert.ok(!draftHidden.body.some((a) => a.id === createdNews.body.id));

    // Publication + upload image vérifiée
    const pubRes = await request
        .put(`/api/admin/news/${createdNews.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'publie' });
    assert.equal(pubRes.status, 200);

    const imgUpload = await request
        .post(`/api/admin/news/${createdNews.body.id}/image`)
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
            filename: 'tournoi.png',
            contentType: 'image/png'
        });
    assert.equal(imgUpload.status, 200);
    assert.match(imgUpload.body.image_url, /^\/uploads\/news\/[a-f0-9]{36}\.png$/);

    const searched = await request.get('/api/news').query({ q: 'Labé' });
    assert.equal(searched.status, 200);
    assert.ok(searched.body.some((a) => a.id === createdNews.body.id && a.is_featured === true));

    // Archivage -> disparaît immédiatement du site public
    const archived = await request
        .post(`/api/admin/news/${createdNews.body.id}/archive`)
        .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(archived.status, 200);

    const afterArchive = await request.get('/api/news').query({ q: 'Labé' });
    assert.ok(!afterArchive.body.some((a) => a.id === createdNews.body.id));

    const miss = await request.get('/api/news').query({ q: 'inexistant-xyz' });
    assert.equal(miss.status, 200);
    assert.equal(miss.body.length, 0);

    const createdMatch = await request
        .post('/api/admin/matches')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
            team_name: 'U13-U15',
            opponent: 'Labé FC',
            competition: 'Match amical',
            match_date: 'Sam. 10 Janv. 2027 · 15h00',
            location: 'Grand Stade Régional de Labé',
            status: 'programme'
        });
    assert.equal(createdMatch.status, 201);

    const matches = await request.get('/api/matches');
    assert.equal(matches.status, 200);
    assert.ok(matches.body.some((m) => m.id === createdMatch.body.id));

    const updatedMatch = await request
        .put(`/api/admin/matches/${createdMatch.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'termine', score_home: 3, score_away: 1 });
    assert.equal(updatedMatch.status, 200);

    assert.equal((await request.delete(`/api/admin/news/${createdNews.body.id}`).set('Authorization', `Bearer ${adminToken}`)).status, 200);
    assert.equal((await request.delete(`/api/admin/matches/${createdMatch.body.id}`).set('Authorization', `Bearer ${adminToken}`)).status, 200);
});

test('gère les abonnements par thématique, les préférences, le désabonnement et les notifications', async () => {
    // Refuse sans consentement explicite
    const noConsent = await request.post('/api/subscriptions').send({
        email: 'supporter@example.com',
        topics: ['club', 'matchs'],
        consent: false
    });
    assert.equal(noConsent.status, 400);

    // Refuse sans thématique
    const noTopics = await request.post('/api/subscriptions').send({
        email: 'supporter@example.com',
        topics: [],
        consent: true
    });
    assert.equal(noTopics.status, 400);

    // Inscription valide avec consentement et thématiques
    const sub = await request.post('/api/subscriptions').send({
        email: 'Supporter@Example.com',
        fullname: 'Ibrahima Bah',
        topics: ['matchs', 'boutique'],
        consent: true,
        source_page: 'accueil'
    });
    assert.equal(sub.status, 201);
    assert.match(sub.body.unsubscribe_token, /^[a-f0-9]{48}$/);

    // Lecture et mise à jour des préférences via le jeton
    const manageGet = await request.get('/api/subscriptions/manage').query({ token: sub.body.unsubscribe_token });
    assert.equal(manageGet.status, 200);
    assert.equal(manageGet.body.email, 'supporter@example.com');
    assert.deepEqual(manageGet.body.topics, ['matchs', 'boutique']);

    const managePut = await request.put('/api/subscriptions/manage').send({
        token: sub.body.unsubscribe_token,
        fullname: 'Ibrahima Bah',
        topics: ['matchs']
    });
    assert.equal(managePut.status, 200);

    // Admin : publication de notification ciblant "matchs" -> recipient_count = 1
    const sessionForEmail = (email) => new Promise((resolve, reject) => {
        db.get(
            `SELECT s.token FROM auth_sessions s
             JOIN users u ON u.id = s.user_id
             WHERE u.email = ? ORDER BY s.expires_at DESC LIMIT 1`,
            [email],
            (error, row) => error ? reject(error) : resolve(row?.token)
        );
    });
    const adminToken = await sessionForEmail('admin@academiefady.com');
    const playerToken = await sessionForEmail('joueur.test@example.com');

    assert.equal((await request.get('/api/admin/subscribers')).status, 401);
    assert.equal((await request.get('/api/admin/subscribers').set('Authorization', `Bearer ${playerToken}`)).status, 403);

    const createdNotif = await request
        .post('/api/admin/notifications')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
            title: 'Match U13-U15 ce week-end',
            message: 'Coup d’envoi samedi à 15h00 au Stade Régional.',
            topic: 'matchs',
            link_url: '/html/actualites.html#calendrier'
        });
    assert.equal(createdNotif.status, 201);
    assert.equal(createdNotif.body.recipient_count, 1);

    // Visible publiquement dans la cloche
    const publicNotifs = await request.get('/api/notifications');
    assert.equal(publicNotifs.status, 200);
    assert.ok(publicNotifs.body.some((n) => n.id === createdNotif.body.id));

    // Export CSV admin
    const csvRes = await request
        .get('/api/admin/subscribers/export.csv')
        .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.text, /supporter@example\.com/);

    // Désabonnement immédiat par jeton
    const unsub = await request.post('/api/subscriptions/unsubscribe').send({ token: sub.body.unsubscribe_token });
    assert.equal(unsub.status, 200);
    assert.equal(unsub.body.status, 'unsubscribed');

    const afterUnsub = await request.get('/api/subscriptions/manage').query({ token: sub.body.unsubscribe_token });
    assert.equal(afterUnsub.body.status, 'unsubscribed');

    // Nettoyage
    assert.equal((await request.delete(`/api/admin/notifications/${createdNotif.body.id}`).set('Authorization', `Bearer ${adminToken}`)).status, 200);
});
