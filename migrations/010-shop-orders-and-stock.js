function run(db, sql, parameters = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, parameters, (error) => error ? reject(error) : resolve());
    });
}

function all(db, sql, parameters = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, parameters, (error, rows) => error ? reject(error) : resolve(rows));
    });
}

module.exports = {
    version: 10,
    name: 'shop-orders-and-stock',
    async up(db) {
        const productColumns = await all(db, 'PRAGMA table_info(products)');
        if (!productColumns.some((column) => column.name === 'stock_quantity')) {
            await run(db, 'ALTER TABLE products ADD COLUMN stock_quantity INTEGER NOT NULL DEFAULT 25');
        }
        if (!productColumns.some((column) => column.name === 'updated_at')) {
            await run(db, 'ALTER TABLE products ADD COLUMN updated_at DATETIME');
        }

        await run(db, `CREATE TABLE IF NOT EXISTS shop_orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_number TEXT UNIQUE NOT NULL,
            user_id INTEGER,
            customer_name TEXT NOT NULL,
            customer_phone TEXT NOT NULL,
            customer_email TEXT NOT NULL DEFAULT '',
            delivery_mode TEXT NOT NULL CHECK(delivery_mode IN ('pickup', 'delivery')),
            delivery_address TEXT NOT NULL DEFAULT '',
            delivery_coordinates TEXT,
            delivery_status TEXT NOT NULL DEFAULT 'en_preparation'
                CHECK(delivery_status IN ('en_preparation', 'prete_retrait', 'en_livraison', 'livree', 'annulee')),
            payment_method TEXT NOT NULL
                CHECK(payment_method IN ('orange_money', 'mtn_momo', 'paycard', 'card', 'bank_transfer', 'cash_on_delivery')),
            payment_reference TEXT NOT NULL DEFAULT '',
            payment_status TEXT NOT NULL DEFAULT 'en_attente'
                CHECK(payment_status IN ('en_attente', 'en_verification', 'paye', 'refuse', 'rembourse')),
            payment_note TEXT NOT NULL DEFAULT '',
            subtotal_gnf INTEGER NOT NULL CHECK(subtotal_gnf >= 0),
            delivery_fee_gnf INTEGER NOT NULL DEFAULT 0 CHECK(delivery_fee_gnf >= 0),
            total_gnf INTEGER NOT NULL CHECK(total_gnf >= 0),
            order_status TEXT NOT NULL DEFAULT 'nouvelle'
                CHECK(order_status IN ('nouvelle', 'confirmee', 'expediee', 'terminee', 'annulee')),
            stock_restored INTEGER NOT NULL DEFAULT 0 CHECK(stock_restored IN (0, 1)),
            admin_notes TEXT NOT NULL DEFAULT '',
            verified_by INTEGER,
            verified_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id),
            FOREIGN KEY (verified_by) REFERENCES users (id)
        )`);

        await run(db, `CREATE TABLE IF NOT EXISTS shop_order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            product_id INTEGER NOT NULL,
            product_name TEXT NOT NULL,
            size TEXT NOT NULL DEFAULT '',
            unit_price_gnf INTEGER NOT NULL CHECK(unit_price_gnf >= 0),
            quantity INTEGER NOT NULL CHECK(quantity > 0),
            line_total_gnf INTEGER NOT NULL CHECK(line_total_gnf >= 0),
            FOREIGN KEY (order_id) REFERENCES shop_orders (id) ON DELETE CASCADE,
            FOREIGN KEY (product_id) REFERENCES products (id)
        )`);

        await run(db, 'CREATE INDEX IF NOT EXISTS idx_shop_orders_created_at ON shop_orders (created_at DESC)');
        await run(db, 'CREATE INDEX IF NOT EXISTS idx_shop_order_items_order_id ON shop_order_items (order_id)');
    }
};
