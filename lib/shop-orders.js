const { isValidEmail } = require('./security');

const DELIVERY_FEE_GNF = 25000;
const MAX_ITEMS_PER_ORDER = 30;
const MAX_QTY_PER_ITEM = 50;

const PAYMENT_METHODS = [
    {
        id: 'orange_money',
        label: 'Orange Money Guinée',
        short_label: 'Orange Money',
        badge: 'OM',
        color: '#ff6600',
        is_electronic: true,
        requires_reference: false,
        instructions: 'Effectuez votre transfert Orange Money vers le numéro marchand de l’académie (confirmé par l’administration après commande), puis saisissez votre référence de transaction (ID SMS). Ne communiquez jamais votre code secret PIN.',
        merchant_hint: 'Numéro marchand Orange Money communiqué par l’académie (Labé)'
    },
    {
        id: 'mtn_momo',
        label: 'MTN Mobile Money (MoMo)',
        short_label: 'MTN MoMo',
        badge: 'MoMo',
        color: '#eab308',
        is_electronic: true,
        requires_reference: false,
        instructions: 'Effectuez votre transfert MTN MoMo puis renseignez la référence reçue par SMS pour vérification rapide par notre équipe. Ne saisissez jamais votre code PIN.',
        merchant_hint: 'Numéro marchand MTN MoMo communiqué par l’académie (Labé)'
    },
    {
        id: 'paycard',
        label: 'PayCard Guinée',
        short_label: 'PayCard',
        badge: 'PayCard',
        color: '#059669',
        is_electronic: true,
        requires_reference: false,
        instructions: 'Réglez via votre portefeuille ou application PayCard Guinée, puis indiquez le numéro de transaction PayCard pour validation par l’académie. Aucun identifiant ni mot de passe PayCard n’est demandé ici.',
        merchant_hint: 'Compte marchand PayCard communiqué par l’académie'
    },
    {
        id: 'card',
        label: 'Carte bancaire (Visa / Mastercard)',
        short_label: 'Carte bancaire',
        badge: 'VISA / MC',
        color: '#1e3a8a',
        is_electronic: true,
        requires_reference: false,
        instructions: 'Par sécurité, aucun numéro de carte ni code CVV n’est collecté sur ce site. Enregistrez votre commande et l’académie vous transmettra le lien de règlement sécurisé ou un terminal de paiement.',
        merchant_hint: 'Aucun numéro de carte bancaire requis sur ce formulaire'
    },
    {
        id: 'bank_transfer',
        label: 'Virement bancaire',
        short_label: 'Virement',
        badge: 'RIB',
        color: '#475569',
        is_electronic: true,
        requires_reference: false,
        instructions: 'Effectuez un virement en francs guinéens (GNF) en précisant votre numéro de commande en libellé, puis saisissez la référence de l’opération.',
        merchant_hint: 'RIB communiqué sur demande par l’administration'
    },
    {
        id: 'cash_on_delivery',
        label: 'Paiement à la livraison / au retrait',
        short_label: 'Espèces',
        badge: 'GNF',
        color: '#0f766e',
        is_electronic: false,
        requires_reference: false,
        instructions: 'Réglez directement en espèces (GNF) lors du retrait à l’Académie FADY Football ou à la réception de votre livraison à Labé.',
        merchant_hint: 'Paiement en espèces à la remise des articles'
    }
];

const PAYMENT_METHOD_MAP = new Map(PAYMENT_METHODS.map((method) => [method.id, method]));
const VALID_PAYMENT_METHODS = new Set(PAYMENT_METHOD_MAP.keys());
const VALID_PAYMENT_STATUSES = new Set(['en_attente', 'en_verification', 'paye', 'refuse', 'rembourse']);
const VALID_DELIVERY_STATUSES = new Set(['en_preparation', 'prete_retrait', 'en_livraison', 'livree', 'annulee']);
const VALID_ORDER_STATUSES = new Set(['nouvelle', 'confirmee', 'expediee', 'terminee', 'annulee']);

function sanitizeSingleLine(value, maxLength) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLength || /[\u0000-\u001F\u007F<>]/.test(trimmed)) return '';
    return trimmed;
}

function sanitizeMultiline(value, maxLength) {
    if (typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (trimmed.length > maxLength || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/.test(trimmed)) return null;
    return trimmed;
}

function normalizePhone(value) {
    if (typeof value !== 'string') return '';
    const cleaned = value.trim().replace(/[^\d+]/g, '');
    const digitsOnly = cleaned.replace(/\D/g, '');
    if (digitsOnly.length < 8 || digitsOnly.length > 15) return '';
    return cleaned.slice(0, 20);
}

function phonesMatch(storedPhone, inputPhone) {
    const digitsA = String(storedPhone || '').replace(/\D/g, '');
    const digitsB = String(inputPhone || '').replace(/\D/g, '');
    if (!digitsA || !digitsB) return false;
    return digitsA === digitsB || (digitsA.length >= 9 && digitsB.length >= 9 && digitsA.slice(-9) === digitsB.slice(-9));
}

function parseCoordinates(value) {
    if (!value) return null;
    if (typeof value !== 'object') return null;
    const lat = Number(value.lat);
    const lng = Number(value.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return null;
    }
    return JSON.stringify({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
}

function dbRun(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
            if (err) return reject(err);
            resolve(this);
        });
    });
}

function dbGet(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
    });
}

function dbAll(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
    });
}

function formatOrderNumber(id, date = new Date()) {
    const year = date.getUTCFullYear();
    return `CMD-${year}-${String(id).padStart(4, '0')}`;
}

function formatOrderRow(row, items = [], includeAdmin = false) {
    let coords = null;
    if (row.delivery_coordinates) {
        try {
            coords = JSON.parse(row.delivery_coordinates);
        } catch {
            coords = null;
        }
    }
    const methodInfo = PAYMENT_METHOD_MAP.get(row.payment_method);
    const formatted = {
        id: row.id,
        order_number: row.order_number,
        customer_name: row.customer_name,
        customer_phone: row.customer_phone,
        customer_email: row.customer_email || '',
        delivery_mode: row.delivery_mode,
        delivery_address: row.delivery_address || '',
        delivery_coordinates: coords,
        delivery_status: row.delivery_status,
        payment_method: row.payment_method,
        payment_method_label: methodInfo ? methodInfo.label : row.payment_method,
        payment_reference: row.payment_reference || '',
        payment_status: row.payment_status,
        payment_note: row.payment_note || '',
        subtotal_gnf: row.subtotal_gnf,
        delivery_fee_gnf: row.delivery_fee_gnf,
        total_gnf: row.total_gnf,
        currency: 'GNF',
        order_status: row.order_status,
        created_at: row.created_at,
        updated_at: row.updated_at,
        verified_at: row.verified_at || null,
        items: items.map((item) => ({
            id: item.id,
            product_id: item.product_id,
            product_name: item.product_name,
            size: item.size || '',
            unit_price_gnf: item.unit_price_gnf,
            quantity: item.quantity,
            line_total_gnf: item.line_total_gnf
        }))
    };
    if (includeAdmin) {
        formatted.user_id = row.user_id || null;
        formatted.admin_notes = row.admin_notes || '';
        formatted.stock_restored = row.stock_restored === 1;
        formatted.verified_by = row.verified_by || null;
    }
    return formatted;
}

async function resolveOptionalUser(db, req) {
    const authorization = req.get('Authorization') || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) return null;
    const session = await dbGet(
        db,
        `SELECT u.id, u.email FROM auth_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at > ?`,
        [token, Date.now()]
    );
    return session || null;
}

function registerShopOrderRoutes(app, { db, isAdmin, requireAuthenticated, publicWriteLimiter }) {
    // 1. Moyens de paiement électroniques (Guinée) et frais de livraison
    app.get('/api/shop/payment-methods', (req, res) => {
        res.json({
            currency: 'GNF',
            delivery_fee_gnf: DELIVERY_FEE_GNF,
            methods: PAYMENT_METHODS
        });
    });

    // 2. Créer une commande boutique (client invité ou connecté)
    app.post('/api/orders', publicWriteLimiter, async (req, res) => {
        const customerName = sanitizeSingleLine(req.body?.customer_name, 120);
        const customerPhone = normalizePhone(req.body?.customer_phone);
        const rawEmail = typeof req.body?.customer_email === 'string' ? req.body.customer_email.trim().toLowerCase() : '';
        const deliveryMode = req.body?.delivery_mode === 'delivery' ? 'delivery' : (req.body?.delivery_mode === 'pickup' ? 'pickup' : '');
        const deliveryAddress = sanitizeMultiline(req.body?.delivery_address || '', 400);
        const deliveryCoordinates = parseCoordinates(req.body?.delivery_coordinates);
        const paymentMethod = typeof req.body?.payment_method === 'string' ? req.body.payment_method.trim() : '';
        const rawReference = typeof req.body?.payment_reference === 'string' ? req.body.payment_reference.trim() : '';
        const paymentReference = rawReference ? sanitizeSingleLine(rawReference, 80) : '';
        const paymentNote = sanitizeMultiline(req.body?.payment_note || '', 300);
        const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

        if (!customerName || customerName.length < 2) {
            return res.status(400).json({ message: 'Indiquez votre nom complet.' });
        }
        if (!customerPhone) {
            return res.status(400).json({ message: 'Indiquez un numéro de téléphone valide (ex. +224 620 00 00 00).' });
        }
        if (rawEmail && !isValidEmail(rawEmail)) {
            return res.status(400).json({ message: 'Adresse email invalide.' });
        }
        if (!deliveryMode) {
            return res.status(400).json({ message: 'Choisissez un mode de réception (retrait ou livraison).' });
        }
        if (deliveryAddress === null || paymentNote === null) {
            return res.status(400).json({ message: 'Certains champs contiennent des caractères invalides.' });
        }
        if (deliveryMode === 'delivery' && !deliveryAddress && !deliveryCoordinates) {
            return res.status(400).json({ message: 'Indiquez une adresse ou un quartier pour la livraison à Labé.' });
        }
        if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
            return res.status(400).json({ message: 'Choisissez un moyen de paiement valide.' });
        }
        if (rawReference && !paymentReference) {
            return res.status(400).json({ message: 'La référence de paiement est invalide.' });
        }
        // Protection : refuser une saisie qui ressemble à un numéro de carte complet (13 à 19 chiffres)
        if (paymentReference && /^\d{13,19}$/.test(paymentReference.replace(/[\s-]/g, ''))) {
            return res.status(400).json({
                message: 'Ne saisissez jamais un numéro de carte bancaire ici. Indiquez uniquement une référence de transaction.'
            });
        }
        if (rawItems.length === 0 || rawItems.length > MAX_ITEMS_PER_ORDER) {
            return res.status(400).json({ message: 'Votre panier est vide ou contient trop d’articles.' });
        }

        // Consolider les doublons (même product_id + même taille)
        const consolidated = new Map();
        for (const entry of rawItems) {
            const productId = Number(entry?.product_id);
            const quantity = Number(entry?.quantity);
            const size = typeof entry?.size === 'string' ? entry.size.trim().slice(0, 20) : '';
            if (!Number.isSafeInteger(productId) || productId < 1 || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QTY_PER_ITEM) {
                return res.status(400).json({ message: 'Un article du panier ou sa quantité est invalide.' });
            }
            if (size && /[\u0000-\u001F\u007F<>]/.test(size)) {
                return res.status(400).json({ message: 'Taille d’article invalide.' });
            }
            const key = `${productId}::${size}`;
            const current = consolidated.get(key);
            if (current) {
                const nextQty = current.quantity + quantity;
                if (nextQty > MAX_QTY_PER_ITEM) {
                    return res.status(400).json({ message: `Quantité maximale dépassée (${MAX_QTY_PER_ITEM} par article).` });
                }
                current.quantity = nextQty;
            } else {
                consolidated.set(key, { product_id: productId, size, quantity });
            }
        }

        const requestedItems = Array.from(consolidated.values());
        let optionalUser = null;
        try {
            optionalUser = await resolveOptionalUser(db, req);
        } catch {
            optionalUser = null;
        }

        try {
            await dbRun(db, 'BEGIN IMMEDIATE');

            // Vérifier le stock total demandé par produit (toutes tailles confondues)
            const totalQtyByProduct = new Map();
            for (const item of requestedItems) {
                totalQtyByProduct.set(item.product_id, (totalQtyByProduct.get(item.product_id) || 0) + item.quantity);
            }

            const productMap = new Map();
            for (const [productId, neededQty] of totalQtyByProduct.entries()) {
                const product = await dbGet(
                    db,
                    'SELECT id, name, price_gnf, stock_quantity, is_active FROM products WHERE id = ?',
                    [productId]
                );
                if (!product || product.is_active !== 1) {
                    await dbRun(db, 'ROLLBACK');
                    return res.status(400).json({ message: 'Un article de votre panier n’est plus disponible.' });
                }
                const stock = Number(product.stock_quantity ?? 0);
                if (stock < neededQty) {
                    await dbRun(db, 'ROLLBACK');
                    return res.status(409).json({
                        message: stock === 0
                            ? `« ${product.name} » est actuellement en rupture de stock.`
                            : `Stock insuffisant pour « ${product.name} » (${stock} disponible(s)).`
                    });
                }
                productMap.set(productId, product);
            }

            let subtotalGnf = 0;
            const resolvedItems = requestedItems.map((item) => {
                const product = productMap.get(item.product_id);
                const lineTotal = product.price_gnf * item.quantity;
                subtotalGnf += lineTotal;
                return {
                    product_id: product.id,
                    product_name: product.name,
                    size: item.size,
                    unit_price_gnf: product.price_gnf,
                    quantity: item.quantity,
                    line_total_gnf: lineTotal
                };
            });

            const deliveryFeeGnf = deliveryMode === 'delivery' ? DELIVERY_FEE_GNF : 0;
            const totalGnf = subtotalGnf + deliveryFeeGnf;
            const paymentStatus = paymentMethod !== 'cash_on_delivery' && paymentReference
                ? 'en_verification'
                : 'en_attente';
            const tempNumber = `TMP-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

            const insertOrder = await dbRun(
                db,
                `INSERT INTO shop_orders (
                    order_number, user_id, customer_name, customer_phone, customer_email,
                    delivery_mode, delivery_address, delivery_coordinates, delivery_status,
                    payment_method, payment_reference, payment_status, payment_note,
                    subtotal_gnf, delivery_fee_gnf, total_gnf, order_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'en_preparation', ?, ?, ?, ?, ?, ?, ?, 'nouvelle')`,
                [
                    tempNumber,
                    optionalUser ? optionalUser.id : null,
                    customerName,
                    customerPhone,
                    rawEmail || (optionalUser ? optionalUser.email : ''),
                    deliveryMode,
                    deliveryMode === 'delivery' ? deliveryAddress : 'Retrait à l’Académie FADY Football (Labé)',
                    deliveryMode === 'delivery' ? deliveryCoordinates : null,
                    paymentMethod,
                    paymentReference,
                    paymentStatus,
                    paymentNote,
                    subtotalGnf,
                    deliveryFeeGnf,
                    totalGnf
                ]
            );

            const orderId = insertOrder.lastID;
            const orderNumber = formatOrderNumber(orderId);
            await dbRun(db, 'UPDATE shop_orders SET order_number = ? WHERE id = ?', [orderNumber, orderId]);

            for (const item of resolvedItems) {
                await dbRun(
                    db,
                    `INSERT INTO shop_order_items (
                        order_id, product_id, product_name, size, unit_price_gnf, quantity, line_total_gnf
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [
                        orderId,
                        item.product_id,
                        item.product_name,
                        item.size,
                        item.unit_price_gnf,
                        item.quantity,
                        item.line_total_gnf
                    ]
                );
            }

            for (const [productId, neededQty] of totalQtyByProduct.entries()) {
                const updatedStock = await dbRun(
                    db,
                    `UPDATE products
                     SET stock_quantity = stock_quantity - ?, updated_at = CURRENT_TIMESTAMP
                     WHERE id = ? AND stock_quantity >= ?`,
                    [neededQty, productId, neededQty]
                );
                if (updatedStock.changes !== 1) {
                    throw new Error('Conflit de stock lors de la validation de la commande.');
                }
            }

            await dbRun(db, 'COMMIT');

            const orderRow = await dbGet(db, 'SELECT * FROM shop_orders WHERE id = ?', [orderId]);
            const itemRows = await dbAll(db, 'SELECT * FROM shop_order_items WHERE order_id = ? ORDER BY id', [orderId]);
            const methodInfo = PAYMENT_METHOD_MAP.get(paymentMethod);

            res.status(201).json({
                message: paymentStatus === 'en_verification'
                    ? 'Commande enregistrée ! Votre référence de paiement sera vérifiée par l’administration.'
                    : 'Commande enregistrée avec succès !',
                order: formatOrderRow(orderRow, itemRows, false),
                payment_instructions: methodInfo ? methodInfo.instructions : ''
            });
        } catch (error) {
            await dbRun(db, 'ROLLBACK').catch(() => {});
            console.error('Échec de création de commande boutique:', error.message);
            res.status(500).json({ message: 'Impossible d’enregistrer la commande pour le moment.' });
        }
    });

    // 3. Soumettre / mettre à jour la référence de paiement électronique (vérifiée par téléphone)
    app.post('/api/orders/:orderNumber/payment-reference', publicWriteLimiter, async (req, res) => {
        const orderNumber = sanitizeSingleLine(req.params.orderNumber, 40).toUpperCase();
        const phone = normalizePhone(req.body?.phone);
        const reference = sanitizeSingleLine(req.body?.payment_reference, 80);

        if (!orderNumber || !phone || !reference) {
            return res.status(400).json({ message: 'Indiquez le numéro de commande, votre téléphone et la référence de transaction.' });
        }
        if (/^\d{13,19}$/.test(reference.replace(/[\s-]/g, ''))) {
            return res.status(400).json({
                message: 'Ne saisissez jamais un numéro de carte bancaire. Indiquez uniquement la référence de transaction.'
            });
        }

        try {
            const order = await dbGet(db, 'SELECT * FROM shop_orders WHERE UPPER(order_number) = ?', [orderNumber]);
            if (!order || !phonesMatch(order.customer_phone, phone)) {
                return res.status(404).json({ message: 'Commande introuvable avec ces informations.' });
            }
            if (order.order_status === 'annulee' || order.payment_status === 'paye') {
                return res.status(400).json({ message: 'Le paiement de cette commande ne peut plus être modifié.' });
            }

            await dbRun(
                db,
                `UPDATE shop_orders
                 SET payment_reference = ?, payment_status = 'en_verification', updated_at = CURRENT_TIMESTAMP
                 WHERE id = ?`,
                [reference, order.id]
            );
            const updated = await dbGet(db, 'SELECT * FROM shop_orders WHERE id = ?', [order.id]);
            const items = await dbAll(db, 'SELECT * FROM shop_order_items WHERE order_id = ? ORDER BY id', [order.id]);
            res.json({
                message: 'Référence transmise ! L’administration va vérifier votre paiement.',
                order: formatOrderRow(updated, items, false)
            });
        } catch (error) {
            console.error('Échec de mise à jour de référence:', error.message);
            res.status(500).json({ message: 'Impossible d’enregistrer la référence de paiement.' });
        }
    });

    // 4. Suivi public de commande (numéro + téléphone)
    app.get('/api/orders/track', publicWriteLimiter, async (req, res) => {
        const orderNumber = sanitizeSingleLine(String(req.query.order_number || ''), 40).toUpperCase();
        const phone = normalizePhone(String(req.query.phone || ''));
        if (!orderNumber || !phone) {
            return res.status(400).json({ message: 'Indiquez le numéro de commande et le numéro de téléphone utilisé.' });
        }

        try {
            const order = await dbGet(db, 'SELECT * FROM shop_orders WHERE UPPER(order_number) = ?', [orderNumber]);
            if (!order || !phonesMatch(order.customer_phone, phone)) {
                return res.status(404).json({ message: 'Aucune commande trouvée avec ce numéro et ce téléphone.' });
            }
            const items = await dbAll(db, 'SELECT * FROM shop_order_items WHERE order_id = ? ORDER BY id', [order.id]);
            res.json({ order: formatOrderRow(order, items, false) });
        } catch (error) {
            console.error('Échec du suivi de commande:', error.message);
            res.status(500).json({ message: 'Impossible de rechercher cette commande.' });
        }
    });

    // 5. Historique des commandes d'un membre connecté
    app.get('/api/my-orders', requireAuthenticated, async (req, res) => {
        try {
            const orders = await dbAll(
                db,
                `SELECT * FROM shop_orders
                 WHERE user_id = ? OR (customer_email != '' AND LOWER(customer_email) = LOWER(?))
                 ORDER BY created_at DESC, id DESC`,
                [req.user.id, req.user.email]
            );
            const results = [];
            for (const order of orders) {
                const items = await dbAll(db, 'SELECT * FROM shop_order_items WHERE order_id = ? ORDER BY id', [order.id]);
                results.push(formatOrderRow(order, items, false));
            }
            res.json(results);
        } catch (error) {
            console.error('Échec du chargement des commandes membre:', error.message);
            res.status(500).json({ message: 'Impossible de charger vos commandes.' });
        }
    });

    // 6. Administration — liste des commandes + KPIs
    app.get('/api/admin/orders', isAdmin, async (req, res) => {
        try {
            const orders = await dbAll(db, 'SELECT * FROM shop_orders ORDER BY created_at DESC, id DESC');
            const items = await dbAll(db, 'SELECT * FROM shop_order_items ORDER BY id');
            const itemsByOrder = new Map();
            for (const item of items) {
                if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
                itemsByOrder.get(item.order_id).push(item);
            }

            const stockStats = await dbGet(
                db,
                `SELECT
                    SUM(CASE WHEN is_active = 1 AND stock_quantity = 0 THEN 1 ELSE 0 END) AS out_of_stock_count,
                    SUM(CASE WHEN is_active = 1 AND stock_quantity > 0 AND stock_quantity <= 5 THEN 1 ELSE 0 END) AS low_stock_count
                 FROM products`
            );

            let pendingPayments = 0;
            let revenuePaidGnf = 0;
            let toDeliver = 0;
            for (const order of orders) {
                if (order.order_status !== 'annulee' && (order.payment_status === 'en_attente' || order.payment_status === 'en_verification')) {
                    pendingPayments += 1;
                }
                if (order.payment_status === 'paye') {
                    revenuePaidGnf += Number(order.total_gnf) || 0;
                }
                if (order.order_status !== 'annulee' && order.delivery_status !== 'livree' && order.delivery_status !== 'annulee') {
                    toDeliver += 1;
                }
            }

            res.json({
                summary: {
                    total_orders: orders.length,
                    pending_payments: pendingPayments,
                    revenue_paid_gnf: revenuePaidGnf,
                    to_deliver: toDeliver,
                    low_stock_products: stockStats?.low_stock_count || 0,
                    out_of_stock_products: stockStats?.out_of_stock_count || 0
                },
                orders: orders.map((order) => formatOrderRow(order, itemsByOrder.get(order.id) || [], true))
            });
        } catch (error) {
            console.error('Échec du chargement des commandes admin:', error.message);
            res.status(500).json({ message: 'Impossible de charger les commandes.' });
        }
    });

    // 7. Administration — mise à jour paiement, livraison, statut et réapprovisionnement auto sur annulation
    app.put('/api/admin/orders/:id', isAdmin, async (req, res) => {
        const orderId = Number(req.params.id);
        if (!Number.isSafeInteger(orderId) || orderId < 1) {
            return res.status(400).json({ message: 'Identifiant de commande invalide.' });
        }

        const updates = [];
        const params = [];

        if (Object.prototype.hasOwnProperty.call(req.body, 'payment_status')) {
            if (!VALID_PAYMENT_STATUSES.has(req.body.payment_status)) {
                return res.status(400).json({ message: 'Statut de paiement invalide.' });
            }
            updates.push('payment_status = ?');
            params.push(req.body.payment_status);
            if (req.body.payment_status === 'paye' || req.body.payment_status === 'refuse') {
                updates.push('verified_by = ?', 'verified_at = CURRENT_TIMESTAMP');
                params.push(req.user.id);
            }
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'delivery_status')) {
            if (!VALID_DELIVERY_STATUSES.has(req.body.delivery_status)) {
                return res.status(400).json({ message: 'Statut de livraison invalide.' });
            }
            updates.push('delivery_status = ?');
            params.push(req.body.delivery_status);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'order_status')) {
            if (!VALID_ORDER_STATUSES.has(req.body.order_status)) {
                return res.status(400).json({ message: 'Statut de commande invalide.' });
            }
            updates.push('order_status = ?');
            params.push(req.body.order_status);
        }
        if (Object.prototype.hasOwnProperty.call(req.body, 'admin_notes')) {
            const notes = sanitizeMultiline(req.body.admin_notes || '', 1000);
            if (notes === null) {
                return res.status(400).json({ message: 'Les notes administrateur sont invalides.' });
            }
            updates.push('admin_notes = ?');
            params.push(notes);
        }

        if (updates.length === 0) {
            return res.status(400).json({ message: 'Aucune modification à enregistrer.' });
        }

        try {
            await dbRun(db, 'BEGIN IMMEDIATE');
            const existing = await dbGet(db, 'SELECT * FROM shop_orders WHERE id = ?', [orderId]);
            if (!existing) {
                await dbRun(db, 'ROLLBACK');
                return res.status(404).json({ message: 'Commande introuvable.' });
            }

            const becomingCancelled = req.body.order_status === 'annulee' || req.body.delivery_status === 'annulee';
            if (becomingCancelled && existing.stock_restored === 0) {
                const items = await dbAll(db, 'SELECT product_id, quantity FROM shop_order_items WHERE order_id = ?', [orderId]);
                for (const item of items) {
                    await dbRun(
                        db,
                        'UPDATE products SET stock_quantity = stock_quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                        [item.quantity, item.product_id]
                    );
                }
                updates.push('stock_restored = 1');
                if (!Object.prototype.hasOwnProperty.call(req.body, 'order_status')) {
                    updates.push("order_status = 'annulee'");
                }
                if (!Object.prototype.hasOwnProperty.call(req.body, 'delivery_status')) {
                    updates.push("delivery_status = 'annulee'");
                }
            }

            updates.push('updated_at = CURRENT_TIMESTAMP');
            params.push(orderId);

            await dbRun(db, `UPDATE shop_orders SET ${updates.join(', ')} WHERE id = ?`, params);
            await dbRun(db, 'COMMIT');

            const updated = await dbGet(db, 'SELECT * FROM shop_orders WHERE id = ?', [orderId]);
            const updatedItems = await dbAll(db, 'SELECT * FROM shop_order_items WHERE order_id = ? ORDER BY id', [orderId]);
            res.json({
                message: becomingCancelled && existing.stock_restored === 0
                    ? 'Commande annulée et stock réintégré automatiquement.'
                    : 'Commande mise à jour.',
                order: formatOrderRow(updated, updatedItems, true)
            });
        } catch (error) {
            await dbRun(db, 'ROLLBACK').catch(() => {});
            console.error('Échec de mise à jour de commande:', error.message);
            res.status(500).json({ message: 'Impossible de mettre à jour cette commande.' });
        }
    });
}

module.exports = { registerShopOrderRoutes, DELIVERY_FEE_GNF, PAYMENT_METHODS };
