(function() {
    'use strict';

    const CART_STORAGE_KEY = 'fady_shop_cart_v1';
    const FALLBACK_IMAGE = "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='420' viewBox='0 0 600 420'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' x2='1' y1='0' y2='1'%3E%3Cstop offset='0%25' stop-color='%231e3a8a'/%3E%3Cstop offset='100%25' stop-color='%230b1936'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='600' height='420' fill='url(%23g)'/%3E%3Ccircle cx='300' cy='180' r='54' fill='rgba(245,158,11,0.18)' stroke='%23f59e0b' stroke-width='3'/%3E%3Ctext x='300' y='193' text-anchor='middle' font-size='44' fill='%23f59e0b' font-family='Arial,sans-serif'%3E%E2%9A%BD%3C/text%3E%3Ctext x='300' y='280' text-anchor='middle' font-size='22' font-weight='700' fill='%23ffffff' font-family='Arial,sans-serif'%3EAcad%C3%A9mie FADY Football%3C/text%3E%3Ctext x='300' y='312' text-anchor='middle' font-size='15' fill='%23cbd5e1' font-family='Arial,sans-serif'%3EVisuel produit temporairement indisponible%3C/text%3E%3C/svg%3E";

    const DEFAULT_DELIVERY_FEE_GNF = 25000;
    const DEFAULT_PAYMENT_METHODS = [
        {
            id: 'orange_money',
            label: 'Orange Money Guinée',
            short_label: 'Orange Money',
            badge: 'OM',
            color: '#ff6600',
            is_electronic: true,
            instructions: 'Effectuez votre transfert Orange Money vers le numéro marchand de l’académie (confirmé par l’administration après commande), puis saisissez votre référence de transaction (ID SMS). Ne communiquez jamais votre code PIN.'
        },
        {
            id: 'mtn_momo',
            label: 'MTN Mobile Money (MoMo)',
            short_label: 'MTN MoMo',
            badge: 'MoMo',
            color: '#eab308',
            is_electronic: true,
            instructions: 'Effectuez votre transfert MTN MoMo puis renseignez la référence reçue par SMS pour vérification rapide. Ne saisissez jamais votre code PIN.'
        },
        {
            id: 'paycard',
            label: 'PayCard Guinée',
            short_label: 'PayCard',
            badge: 'PayCard',
            color: '#059669',
            is_electronic: true,
            instructions: 'Réglez via votre compte PayCard Guinée, puis saisissez le numéro de transaction PayCard pour validation par l’académie.'
        },
        {
            id: 'card',
            label: 'Carte bancaire (Visa / Mastercard)',
            short_label: 'Carte bancaire',
            badge: 'VISA / MC',
            color: '#1e3a8a',
            is_electronic: true,
            instructions: 'Aucun numéro de carte ni code CVV n’est collecté sur ce site. Validez la commande pour recevoir un lien de paiement sécurisé ou régler au retrait.'
        },
        {
            id: 'bank_transfer',
            label: 'Virement bancaire',
            short_label: 'Virement',
            badge: 'RIB',
            color: '#475569',
            is_electronic: true,
            instructions: 'Effectuez le virement en GNF en indiquant votre numéro de commande, puis renseignez la référence.'
        },
        {
            id: 'cash_on_delivery',
            label: 'Paiement à la livraison / au retrait',
            short_label: 'Espèces',
            badge: 'GNF',
            color: '#0f766e',
            is_electronic: false,
            instructions: 'Réglez en espèces (GNF) au retrait à l’Académie FADY Football ou lors de la livraison à Labé.'
        }
    ];

    const PAYMENT_STATUS_LABELS = {
        en_attente: 'En attente de paiement',
        en_verification: 'Vérification en cours',
        paye: 'Paiement confirmé',
        refuse: 'Paiement refusé',
        rembourse: 'Remboursé'
    };

    const DELIVERY_STATUS_LABELS = {
        en_preparation: 'En préparation',
        prete_retrait: 'Prête pour retrait',
        en_livraison: 'En cours de livraison',
        livree: 'Livrée / Retirée',
        annulee: 'Annulée'
    };

    const ORDER_STATUS_LABELS = {
        nouvelle: 'Nouvelle commande',
        confirmee: 'Confirmée',
        expediee: 'Expédiée / Prête',
        terminee: 'Terminée',
        annulee: 'Annulée'
    };

    const state = {
        products: [],
        productsById: new Map(),
        paymentMethods: DEFAULT_PAYMENT_METHODS,
        deliveryFeeGnf: DEFAULT_DELIVERY_FEE_GNF,
        cart: loadCartFromStorage(),
        selectedDeliveryMode: 'pickup',
        selectedPaymentMethod: 'orange_money',
        deliveryCoordinates: null,
        lastCreatedOrder: null,
        trackedOrder: null,
        offlineMode: false,
        isAdmin: false
    };

    function notify(message, type = 'info') {
        if (typeof showAlert === 'function') {
            showAlert(message, type);
        }
    }

    function money(value) {
        if (typeof formatGnf === 'function') return formatGnf(value);
        const amount = Number(value);
        if (!Number.isInteger(amount) || amount < 0) return '—';
        return `${new Intl.NumberFormat('fr-FR').format(amount)} GNF`;
    }

    function isSafeUrl(url) {
        if (typeof url !== 'string' || !url.trim()) return false;
        const trimmed = url.trim();
        if (trimmed.startsWith('/')) return true;
        try {
            const parsed = new URL(trimmed);
            return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch {
            return false;
        }
    }

    function loadCartFromStorage() {
        try {
            const parsed = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || '[]');
            if (!Array.isArray(parsed)) return [];
            return parsed
                .filter((item) => Number.isSafeInteger(Number(item?.product_id)) && Number.isSafeInteger(Number(item?.quantity)) && Number(item.quantity) > 0)
                .map((item) => ({
                    product_id: Number(item.product_id),
                    size: typeof item.size === 'string' ? item.size.slice(0, 20) : '',
                    quantity: Number(item.quantity)
                }));
        } catch {
            return [];
        }
    }

    function saveCartToStorage() {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
    }

    function cartItemCount() {
        return state.cart.reduce((sum, item) => sum + item.quantity, 0);
    }

    function cartSubtotal() {
        return state.cart.reduce((sum, item) => {
            const product = state.productsById.get(item.product_id);
            return sum + (product ? product.price_gnf * item.quantity : 0);
        }, 0);
    }

    function cartQtyForProduct(productId) {
        return state.cart
            .filter((item) => item.product_id === productId)
            .reduce((sum, item) => sum + item.quantity, 0);
    }

    function syncCartWithStock() {
        const nextCart = [];
        const usedByProduct = new Map();
        for (const item of state.cart) {
            const product = state.productsById.get(item.product_id);
            if (!product || product.stock_quantity <= 0) continue;
            const used = usedByProduct.get(product.id) || 0;
            const allowed = Math.max(0, product.stock_quantity - used);
            if (allowed <= 0) continue;
            const clampedQty = Math.min(item.quantity, allowed);
            nextCart.push({ ...item, quantity: clampedQty });
            usedByProduct.set(product.id, used + clampedQty);
        }
        state.cart = nextCart;
        saveCartToStorage();
    }

    function addToCart(productId, size, quantity = 1) {
        const product = state.productsById.get(Number(productId));
        if (!product) return false;
        if (product.stock_quantity <= 0) {
            notify(`« ${product.name} » est en rupture de stock.`, 'error');
            return false;
        }
        const currentTotal = cartQtyForProduct(product.id);
        if (currentTotal + quantity > product.stock_quantity) {
            notify(`Stock maximal atteint pour « ${product.name} » (${product.stock_quantity} disponible(s)).`, 'error');
            return false;
        }
        const normalizedSize = typeof size === 'string' ? size.trim().slice(0, 20) : '';
        const existing = state.cart.find((item) => item.product_id === product.id && item.size === normalizedSize);
        if (existing) {
            existing.quantity += quantity;
        } else {
            state.cart.push({ product_id: product.id, size: normalizedSize, quantity });
        }
        saveCartToStorage();
        updateCartUI();
        notify(`« ${product.name} » ajouté au panier.`, 'success');
        return true;
    }

    function updateCartItemQty(productId, size, delta) {
        const index = state.cart.findIndex((item) => item.product_id === productId && item.size === size);
        if (index === -1) return;
        const item = state.cart[index];
        const product = state.productsById.get(productId);
        if (!product) {
            state.cart.splice(index, 1);
        } else {
            const nextQty = item.quantity + delta;
            if (nextQty <= 0) {
                state.cart.splice(index, 1);
            } else {
                const otherQty = cartQtyForProduct(productId) - item.quantity;
                if (otherQty + nextQty > product.stock_quantity) {
                    notify(`Stock disponible : ${product.stock_quantity} unité(s).`, 'error');
                    return;
                }
                item.quantity = nextQty;
            }
        }
        saveCartToStorage();
        updateCartUI();
    }

    function removeCartItem(productId, size) {
        state.cart = state.cart.filter((item) => !(item.product_id === productId && item.size === size));
        saveCartToStorage();
        updateCartUI();
    }

    function createStockBadge(stock) {
        const badge = document.createElement('span');
        badge.className = 'product-stock-badge';
        if (stock <= 0) {
            badge.classList.add('is-out');
            badge.textContent = 'Rupture de stock';
        } else if (stock <= 5) {
            badge.classList.add('is-low');
            badge.textContent = `Stock faible · ${stock}`;
        } else {
            badge.classList.add('is-in');
            badge.textContent = `En stock · ${stock}`;
        }
        return badge;
    }

    function resolveImageUrl(url) {
        if (typeof url !== 'string' || !url.trim()) return FALLBACK_IMAGE;
        const trimmed = url.trim();
        if (trimmed.startsWith('/images/') || trimmed.startsWith('/uploads/products/')) {
            return window.location.protocol === 'file:' ? `..${trimmed}` : trimmed;
        }
        return isSafeUrl(trimmed) ? trimmed : FALLBACK_IMAGE;
    }

    async function checkAdminSession() {
        const token = sessionStorage.getItem(AUTH_TOKEN_KEY);
        if (!token) {
            state.isAdmin = false;
            return false;
        }
        try {
            const response = await fetch(`${API_URL}/session`, { headers: authHeaders() });
            if (!response.ok) {
                state.isAdmin = false;
                return false;
            }
            const user = await response.json();
            state.isAdmin = user?.role === 'admin';
            return state.isAdmin;
        } catch {
            state.isAdmin = false;
            return false;
        }
    }

    function renderAdminToolbar() {
        const existing = document.getElementById('shopAdminQuickBar');
        if (!state.isAdmin) {
            if (existing) existing.remove();
            return;
        }
        if (existing) return;
        const section = document.getElementById('produits');
        if (!section) return;

        const bar = document.createElement('div');
        bar.id = 'shopAdminQuickBar';
        bar.className = 'shop-admin-quickbar';

        const copy = document.createElement('div');
        copy.className = 'shop-admin-quickbar-copy';
        const icon = document.createElement('i');
        icon.className = 'fas fa-user-shield';
        icon.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.textContent = 'Mode administrateur actif : ajoutez, modifiez ou remplacez les photos et stocks des produits.';
        copy.append(icon, label);

        const actions = document.createElement('div');
        actions.className = 'shop-admin-quickbar-actions';

        const addLink = document.createElement('a');
        addLink.href = 'dashboard.html?admin=1&tab=admin-shop&sub=products&newProduct=1';
        addLink.className = 'btn-primary btn-sm';
        addLink.textContent = '+ Ajouter un produit';

        const manageLink = document.createElement('a');
        manageLink.href = 'dashboard.html?admin=1&tab=admin-shop&sub=products';
        manageLink.className = 'btn-secondary btn-sm';
        manageLink.textContent = 'Gérer le catalogue';

        actions.append(addLink, manageLink);
        bar.append(copy, actions);
        section.prepend(bar);
    }

    function updateCategoryCounts() {
        const counts = new Map();
        counts.set('all', state.products.length);
        state.products.forEach((product) => {
            const cat = product.category || '';
            counts.set(cat, (counts.get(cat) || 0) + 1);
        });
        document.querySelectorAll('#category-tabs .category-btn').forEach((btn) => {
            const cat = btn.dataset.category || 'all';
            const count = counts.get(cat) || 0;
            let badge = btn.querySelector('.cat-count-badge');
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'cat-count-badge';
                btn.appendChild(badge);
            }
            badge.textContent = String(count);
        });
    }

    function renderOfflineBanner(visible) {
        let banner = document.getElementById('shopOfflineNotice');
        if (!visible) {
            if (banner) banner.remove();
            return;
        }
        if (banner) return;
        const grid = document.getElementById('product-list');
        if (!grid || !grid.parentNode) return;
        banner = document.createElement('div');
        banner.id = 'shopOfflineNotice';
        banner.className = 'shop-offline-notice';
        banner.setAttribute('role', 'status');
        const text = document.createElement('span');
        text.textContent = 'Aperçu hors ligne du catalogue : les 60 exemples produits sont affichés. Démarrez ou ouvrez le site sur http://localhost:3000/html/boutique.html pour passer commande en direct.';
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'btn-secondary btn-sm';
        retryBtn.textContent = 'Réessayer';
        retryBtn.addEventListener('click', loadProducts);
        banner.append(text, retryBtn);
        grid.parentNode.insertBefore(banner, grid);
    }

    function renderProductCard(product) {
        const stock = Number(product.stock_quantity) || 0;
        const card = document.createElement('article');
        card.className = `product-card${stock <= 0 ? ' is-out-of-stock' : ''}`;
        card.dataset.category = product.category || '';
        card.dataset.priceGnf = String(product.price_gnf || 0);
        card.dataset.stock = String(stock);
        card.dataset.sortOrder = String(product.sort_order || 0);
        card.dataset.searchText = `${product.name || ''} ${product.description || ''} ${product.brand || ''}`.toLowerCase();

        let selectedSize = Array.isArray(product.sizes) && product.sizes.length > 0 ? String(product.sizes[0]) : '';

        const imageWrap = document.createElement('div');
        imageWrap.className = 'product-image';

        if (product.badge) {
            const badge = document.createElement('span');
            badge.className = `product-badge${product.badge_style ? ` ${product.badge_style}` : ''}`;
            badge.textContent = product.badge;
            imageWrap.appendChild(badge);
        }

        const wishBtn = document.createElement('button');
        wishBtn.type = 'button';
        wishBtn.className = 'wishlist-btn';
        wishBtn.setAttribute('aria-label', `Ajouter ${product.name} aux favoris`);
        const wishIcon = document.createElement('i');
        wishIcon.className = 'far fa-heart';
        wishIcon.setAttribute('aria-hidden', 'true');
        wishBtn.appendChild(wishIcon);
        wishBtn.addEventListener('click', () => {
            if (typeof toggleWishlist === 'function') toggleWishlist(wishBtn);
        });
        imageWrap.appendChild(wishBtn);

        const img = document.createElement('img');
        img.src = resolveImageUrl(product.image_url);
        img.alt = product.name || 'Article Académie FADY Football';
        img.loading = 'lazy';
        img.addEventListener('error', () => {
            if (img.src !== FALLBACK_IMAGE) img.src = FALLBACK_IMAGE;
        });
        imageWrap.appendChild(img);

        const info = document.createElement('div');
        info.className = 'product-info';

        const metaRow = document.createElement('div');
        metaRow.className = 'product-meta-row';
        if (product.brand) {
            const brand = document.createElement('span');
            brand.className = 'brand-tag';
            brand.textContent = product.brand;
            metaRow.appendChild(brand);
        }
        metaRow.appendChild(createStockBadge(stock));
        info.appendChild(metaRow);

        const title = document.createElement('h4');
        title.textContent = product.name;
        info.appendChild(title);

        if (product.description) {
            const desc = document.createElement('p');
            desc.textContent = product.description;
            info.appendChild(desc);
        }

        if (Array.isArray(product.sizes) && product.sizes.length > 0) {
            const sizesWrap = document.createElement('div');
            sizesWrap.className = 'product-sizes product-sizes--selectable';
            sizesWrap.setAttribute('role', 'group');
            sizesWrap.setAttribute('aria-label', `Tailles pour ${product.name}`);

            const sizeButtons = [];
            product.sizes.slice(0, 8).forEach((sizeVal, idx) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `size-chip${idx === 0 ? ' is-selected' : ''}`;
                btn.textContent = String(sizeVal);
                btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
                btn.addEventListener('click', () => {
                    selectedSize = String(sizeVal);
                    sizeButtons.forEach((other) => {
                        const active = other === btn;
                        other.classList.toggle('is-selected', active);
                        other.setAttribute('aria-pressed', active ? 'true' : 'false');
                    });
                });
                sizeButtons.push(btn);
                sizesWrap.appendChild(btn);
            });
            info.appendChild(sizesWrap);
        }

        const footer = document.createElement('div');
        footer.className = 'product-footer product-footer--ecom';

        const price = document.createElement('div');
        price.className = 'product-price';
        price.textContent = money(product.price_gnf);

        const actions = document.createElement('div');
        actions.className = 'product-card-actions';

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'btn-add-cart';
        addBtn.disabled = stock <= 0;
        const cartIcon = document.createElement('i');
        cartIcon.className = 'fas fa-cart-plus';
        cartIcon.setAttribute('aria-hidden', 'true');
        addBtn.append(cartIcon, stock <= 0 ? ' Indisponible' : ' Panier');
        addBtn.addEventListener('click', () => {
            addToCart(product.id, selectedSize, 1);
        });

        const buyNowBtn = document.createElement('button');
        buyNowBtn.type = 'button';
        buyNowBtn.className = 'btn-buy';
        buyNowBtn.disabled = stock <= 0;
        buyNowBtn.textContent = stock <= 0 ? 'Rupture' : 'Acheter';
        buyNowBtn.addEventListener('click', () => {
            if (addToCart(product.id, selectedSize, 1)) {
                openCheckoutModal();
            }
        });

        actions.append(addBtn, buyNowBtn);
        footer.append(price, actions);
        if (state.isAdmin) {
            const adminEditLink = document.createElement('a');
            adminEditLink.href = `dashboard.html?admin=1&tab=admin-shop&sub=products&editProduct=${encodeURIComponent(product.id)}`;
            adminEditLink.className = 'btn-admin-edit-product';
            const editIcon = document.createElement('i');
            editIcon.className = 'fas fa-pen';
            editIcon.setAttribute('aria-hidden', 'true');
            adminEditLink.append(editIcon, ' Modifier ce produit (Admin)');
            footer.appendChild(adminEditLink);
        }
        info.appendChild(footer);
        card.append(imageWrap, info);
        return card;
    }

    function applyFilters() {
        const grid = document.getElementById('product-list');
        if (!grid) return;

        const activeTab = document.querySelector('#category-tabs .category-btn.active');
        const category = activeTab?.dataset.category || 'all';
        const query = (document.getElementById('shopSearchInput')?.value || '').toLowerCase().trim();
        const sortVal = document.getElementById('shopSortSelect')?.value || 'default';
        const inStockOnly = Boolean(document.getElementById('shopInStockOnly')?.checked);

        const cards = Array.from(grid.querySelectorAll('.product-card'));
        if (sortVal === 'price-asc') {
            cards.sort((a, b) => Number(a.dataset.priceGnf) - Number(b.dataset.priceGnf));
        } else if (sortVal === 'price-desc') {
            cards.sort((a, b) => Number(b.dataset.priceGnf) - Number(a.dataset.priceGnf));
        } else if (sortVal === 'stock-desc') {
            cards.sort((a, b) => Number(b.dataset.stock) - Number(a.dataset.stock));
        } else {
            cards.sort((a, b) => Number(a.dataset.sortOrder) - Number(b.dataset.sortOrder));
        }

        let visible = 0;
        cards.forEach((card) => {
            const matchCat = category === 'all' || card.dataset.category === category;
            const matchQuery = !query || (card.dataset.searchText || '').includes(query);
            const matchStock = !inStockOnly || Number(card.dataset.stock) > 0;
            const show = matchCat && matchQuery && matchStock;
            card.style.display = show ? 'flex' : 'none';
            if (show) visible += 1;
            grid.appendChild(card);
        });

        const countLabel = document.getElementById('shopResultCount');
        if (countLabel) {
            countLabel.textContent = `${visible} article${visible > 1 ? 's' : ''} affiché${visible > 1 ? 's' : ''}`;
        }

        let emptyState = grid.querySelector('.shop-empty-state');
        if (visible === 0 && cards.length > 0) {
            if (!emptyState) {
                emptyState = document.createElement('p');
                emptyState.className = 'shop-catalog-status shop-empty-state';
                emptyState.textContent = 'Aucun article ne correspond à vos filtres.';
                grid.appendChild(emptyState);
            }
        } else if (emptyState) {
            emptyState.remove();
        }
    }

    function updateCartUI() {
        const count = cartItemCount();
        document.querySelectorAll('[data-cart-count]').forEach((badge) => {
            badge.textContent = String(count);
            badge.hidden = count === 0;
        });

        const list = document.getElementById('shopCartItems');
        const subtotalEl = document.getElementById('shopCartSubtotal');
        const checkoutBtn = document.getElementById('shopCartCheckoutBtn');
        const clearBtn = document.getElementById('shopCartClearBtn');
        if (!list) return;

        list.replaceChildren();
        if (state.cart.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'cart-empty-state';
            const icon = document.createElement('i');
            icon.className = 'fas fa-shopping-bag';
            icon.setAttribute('aria-hidden', 'true');
            const p = document.createElement('p');
            p.textContent = 'Votre panier est vide pour le moment.';
            empty.append(icon, p);
            list.appendChild(empty);
            if (subtotalEl) subtotalEl.textContent = money(0);
            if (checkoutBtn) checkoutBtn.disabled = true;
            if (clearBtn) clearBtn.disabled = true;
            return;
        }

        state.cart.forEach((item) => {
            const product = state.productsById.get(item.product_id);
            if (!product) return;

            const row = document.createElement('div');
            row.className = 'cart-item-row';

            const img = document.createElement('img');
            img.src = resolveImageUrl(product.image_url);
            img.alt = product.name;
            img.className = 'cart-item-thumb';
            img.addEventListener('error', () => {
                if (img.src !== FALLBACK_IMAGE) img.src = FALLBACK_IMAGE;
            });

            const details = document.createElement('div');
            details.className = 'cart-item-details';

            const name = document.createElement('strong');
            name.textContent = product.name;
            details.appendChild(name);

            if (item.size) {
                const size = document.createElement('span');
                size.className = 'cart-item-size';
                size.textContent = `Taille : ${item.size}`;
                details.appendChild(size);
            }

            const unit = document.createElement('span');
            unit.className = 'cart-item-price';
            unit.textContent = `${money(product.price_gnf)} × ${item.quantity} = ${money(product.price_gnf * item.quantity)}`;
            details.appendChild(unit);

            const controls = document.createElement('div');
            controls.className = 'cart-item-controls';

            const minus = document.createElement('button');
            minus.type = 'button';
            minus.textContent = '−';
            minus.setAttribute('aria-label', `Diminuer la quantité de ${product.name}`);
            minus.addEventListener('click', () => updateCartItemQty(item.product_id, item.size, -1));

            const qty = document.createElement('span');
            qty.textContent = String(item.quantity);

            const plus = document.createElement('button');
            plus.type = 'button';
            plus.textContent = '+';
            plus.setAttribute('aria-label', `Augmenter la quantité de ${product.name}`);
            plus.addEventListener('click', () => updateCartItemQty(item.product_id, item.size, 1));

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'cart-item-remove';
            remove.setAttribute('aria-label', `Retirer ${product.name} du panier`);
            const trash = document.createElement('i');
            trash.className = 'fas fa-trash-alt';
            trash.setAttribute('aria-hidden', 'true');
            remove.appendChild(trash);
            remove.addEventListener('click', () => removeCartItem(item.product_id, item.size));

            controls.append(minus, qty, plus, remove);
            details.appendChild(controls);
            row.append(img, details);
            list.appendChild(row);
        });

        if (subtotalEl) subtotalEl.textContent = money(cartSubtotal());
        if (checkoutBtn) checkoutBtn.disabled = false;
        if (clearBtn) clearBtn.disabled = false;
    }

    function openCartDrawer() {
        const drawer = document.getElementById('shopCartDrawer');
        const backdrop = document.getElementById('shopCartBackdrop');
        if (!drawer || !backdrop) return;
        updateCartUI();
        drawer.classList.add('is-open');
        drawer.setAttribute('aria-hidden', 'false');
        backdrop.hidden = false;
    }

    function closeCartDrawer() {
        const drawer = document.getElementById('shopCartDrawer');
        const backdrop = document.getElementById('shopCartBackdrop');
        if (!drawer || !backdrop) return;
        drawer.classList.remove('is-open');
        drawer.setAttribute('aria-hidden', 'true');
        backdrop.hidden = true;
    }

    function updateCheckoutTotals() {
        const subtotal = cartSubtotal();
        const fee = state.selectedDeliveryMode === 'delivery' ? state.deliveryFeeGnf : 0;
        const total = subtotal + fee;

        const summaryList = document.getElementById('checkoutItemsSummary');
        if (summaryList) {
            summaryList.replaceChildren();
            state.cart.forEach((item) => {
                const product = state.productsById.get(item.product_id);
                if (!product) return;
                const li = document.createElement('li');
                const left = document.createElement('span');
                left.textContent = `${item.quantity}× ${product.name}${item.size ? ` (${item.size})` : ''}`;
                const right = document.createElement('strong');
                right.textContent = money(product.price_gnf * item.quantity);
                li.append(left, right);
                summaryList.appendChild(li);
            });
        }

        const subEl = document.getElementById('checkoutSubtotal');
        const feeEl = document.getElementById('checkoutDeliveryFee');
        const totalEl = document.getElementById('checkoutTotal');
        const payAmountEl = document.getElementById('checkoutPayAmount');
        if (subEl) subEl.textContent = money(subtotal);
        if (feeEl) feeEl.textContent = fee === 0 ? 'Gratuit' : money(fee);
        if (totalEl) totalEl.textContent = money(total);
        if (payAmountEl) payAmountEl.textContent = money(total);

        const deliveryBox = document.getElementById('checkoutDeliveryAddressBox');
        if (deliveryBox) deliveryBox.hidden = state.selectedDeliveryMode !== 'delivery';
    }

    function renderPaymentMethodOptions() {
        const container = document.getElementById('checkoutPaymentMethods');
        if (!container) return;
        container.replaceChildren();

        state.paymentMethods.forEach((method) => {
            const label = document.createElement('label');
            label.className = `payment-method-card${state.selectedPaymentMethod === method.id ? ' is-selected' : ''}`;

            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'checkoutPaymentMethod';
            radio.value = method.id;
            radio.checked = state.selectedPaymentMethod === method.id;
            radio.addEventListener('change', () => {
                state.selectedPaymentMethod = method.id;
                renderPaymentMethodOptions();
                updatePaymentInstructions();
            });

            const badge = document.createElement('span');
            badge.className = 'payment-method-badge';
            badge.style.backgroundColor = method.color || '#1e3a8a';
            badge.style.color = method.id === 'mtn_momo' ? '#0f172a' : '#ffffff';
            badge.textContent = method.badge || method.short_label;

            const textWrap = document.createElement('span');
            textWrap.className = 'payment-method-copy';
            const title = document.createElement('strong');
            title.textContent = method.label;
            const hint = document.createElement('small');
            hint.textContent = method.merchant_hint || (method.is_electronic ? 'Paiement électronique' : 'Paiement en espèces');
            textWrap.append(title, hint);

            label.append(radio, badge, textWrap);
            container.appendChild(label);
        });

        updatePaymentInstructions();
    }

    function updatePaymentInstructions() {
        const method = state.paymentMethods.find((m) => m.id === state.selectedPaymentMethod) || state.paymentMethods[0];
        const box = document.getElementById('checkoutPaymentInstructions');
        const refWrap = document.getElementById('checkoutPaymentRefWrap');
        if (box && method) {
            box.replaceChildren();
            const heading = document.createElement('strong');
            heading.textContent = `Instructions — ${method.label}`;
            const text = document.createElement('p');
            text.textContent = method.instructions;
            box.append(heading, text);
        }
        if (refWrap && method) {
            refWrap.hidden = !method.is_electronic || method.id === 'card';
        }
    }

    function openCheckoutModal() {
        if (state.cart.length === 0) {
            notify('Ajoutez au moins un article à votre panier.', 'info');
            return;
        }
        closeCartDrawer();
        const modal = document.getElementById('shopCheckoutModal');
        const formWrap = document.getElementById('checkoutFormView');
        const confirmWrap = document.getElementById('checkoutConfirmView');
        const errorBox = document.getElementById('checkoutErrorBox');
        if (!modal) return;

        // Pré-remplir si utilisateur connecté
        try {
            const user = JSON.parse(localStorage.getItem('user') || 'null');
            if (user && sessionStorage.getItem(AUTH_TOKEN_KEY)) {
                const nameInput = document.getElementById('checkoutName');
                const emailInput = document.getElementById('checkoutEmail');
                if (nameInput && !nameInput.value && user.fullname) nameInput.value = user.fullname;
                if (emailInput && !emailInput.value && user.email) emailInput.value = user.email;
            }
        } catch {
            // Ignorer
        }

        if (errorBox) {
            errorBox.hidden = true;
            errorBox.textContent = '';
        }
        if (formWrap) formWrap.hidden = false;
        if (confirmWrap) confirmWrap.hidden = true;

        updateCheckoutTotals();
        renderPaymentMethodOptions();
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
    }

    function closeCheckoutModal() {
        const modal = document.getElementById('shopCheckoutModal');
        if (!modal) return;
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
    }

    function renderOrderConfirmation(order, instructions) {
        state.lastCreatedOrder = order;
        const formWrap = document.getElementById('checkoutFormView');
        const confirmWrap = document.getElementById('checkoutConfirmView');
        if (formWrap) formWrap.hidden = true;
        if (confirmWrap) confirmWrap.hidden = false;

        document.getElementById('confirmOrderNumber').textContent = order.order_number;
        document.getElementById('confirmOrderTotal').textContent = money(order.total_gnf);
        document.getElementById('confirmOrderPayment').textContent = `${order.payment_method_label} · ${PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status}`;
        document.getElementById('confirmOrderDelivery').textContent = `${order.delivery_mode === 'delivery' ? 'Livraison à Labé' : 'Retrait à l’Académie'} · ${DELIVERY_STATUS_LABELS[order.delivery_status] || order.delivery_status}`;
        const instrEl = document.getElementById('confirmOrderInstructions');
        if (instrEl) instrEl.textContent = instructions || '';
    }

    function renderTrackedOrder(order) {
        state.trackedOrder = order;
        const result = document.getElementById('trackOrderResult');
        if (!result) return;
        result.hidden = false;
        result.replaceChildren();

        const header = document.createElement('div');
        header.className = 'track-order-header';
        const title = document.createElement('strong');
        title.textContent = `${order.order_number} — ${order.customer_name}`;
        const total = document.createElement('span');
        total.className = 'track-order-total';
        total.textContent = money(order.total_gnf);
        header.append(title, total);

        const statuses = document.createElement('div');
        statuses.className = 'track-order-badges';
        const pBadge = document.createElement('span');
        pBadge.className = `order-status-pill is-${order.payment_status}`;
        pBadge.textContent = `Paiement : ${PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status}`;
        const dBadge = document.createElement('span');
        dBadge.className = `order-status-pill is-${order.delivery_status}`;
        dBadge.textContent = `Livraison : ${DELIVERY_STATUS_LABELS[order.delivery_status] || order.delivery_status}`;
        const oBadge = document.createElement('span');
        oBadge.className = `order-status-pill is-${order.order_status}`;
        oBadge.textContent = ORDER_STATUS_LABELS[order.order_status] || order.order_status;
        statuses.append(oBadge, pBadge, dBadge);

        const itemsList = document.createElement('ul');
        itemsList.className = 'track-order-items';
        order.items.forEach((item) => {
            const li = document.createElement('li');
            const label = document.createElement('span');
            label.textContent = `${item.quantity}× ${item.product_name}${item.size ? ` (${item.size})` : ''}`;
            const lineTotal = document.createElement('strong');
            lineTotal.textContent = money(item.line_total_gnf);
            li.append(label, lineTotal);
            itemsList.appendChild(li);
        });

        const meta = document.createElement('p');
        meta.className = 'track-order-meta';
        meta.textContent = `Mode de paiement : ${order.payment_method_label}${order.payment_reference ? ` · Réf. ${order.payment_reference}` : ''} · ${order.delivery_address}`;

        result.append(header, statuses, itemsList, meta);

        // Permettre de soumettre une référence si le paiement est encore en attente
        if (order.order_status !== 'annulee' && order.payment_status === 'en_attente' && order.payment_method !== 'cash_on_delivery') {
            const refForm = document.createElement('form');
            refForm.className = 'track-ref-form';
            const input = document.createElement('input');
            input.type = 'text';
            input.required = true;
            input.maxLength = 80;
            input.placeholder = 'Saisir votre référence Orange Money / MoMo / PayCard';
            const btn = document.createElement('button');
            btn.type = 'submit';
            btn.className = 'btn-primary';
            btn.textContent = 'Envoyer la référence';
            refForm.append(input, btn);

            refForm.addEventListener('submit', async (event) => {
                event.preventDefault();
                btn.disabled = true;
                try {
                    const response = await fetch(`${API_URL}/orders/${encodeURIComponent(order.order_number)}/payment-reference`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            phone: document.getElementById('trackOrderPhone').value.trim(),
                            payment_reference: input.value.trim()
                        })
                    });
                    const data = await response.json();
                    if (!response.ok) throw new Error(data.message || 'Impossible d’enregistrer la référence.');
                    notify(data.message, 'success');
                    renderTrackedOrder(data.order);
                } catch (error) {
                    notify(error.message, 'error');
                } finally {
                    btn.disabled = false;
                }
            });
            result.appendChild(refForm);
        }
    }

    function openTrackModal(prefillNumber = '', prefillPhone = '') {
        const modal = document.getElementById('shopTrackModal');
        if (!modal) return;
        const numInput = document.getElementById('trackOrderNumber');
        const phoneInput = document.getElementById('trackOrderPhone');
        if (prefillNumber && numInput) numInput.value = prefillNumber;
        if (prefillPhone && phoneInput) phoneInput.value = prefillPhone;
        modal.classList.add('active');
        modal.setAttribute('aria-hidden', 'false');
    }

    function closeTrackModal() {
        const modal = document.getElementById('shopTrackModal');
        if (!modal) return;
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
    }

    async function loadProducts() {
        const grid = document.getElementById('product-list');
        if (!grid) return;

        let products = null;
        try {
            const response = await fetch(`${API_URL}/products`);
            const data = await response.json();
            if (!response.ok || !Array.isArray(data)) {
                throw new Error(data?.message || 'Impossible de charger le catalogue.');
            }
            products = data;
            state.offlineMode = false;
            renderOfflineBanner(false);
        } catch (error) {
            console.warn('Serveur boutique indisponible, bascule sur le catalogue d’exemples local:', error);
            if (Array.isArray(window.ACADEMIE_CATALOG_FALLBACK) && window.ACADEMIE_CATALOG_FALLBACK.length > 0) {
                products = window.ACADEMIE_CATALOG_FALLBACK;
                state.offlineMode = true;
                renderOfflineBanner(true);
            } else {
                const failure = document.createElement('p');
                failure.className = 'shop-catalog-status';
                failure.textContent = 'Impossible de joindre le serveur. Vérifiez que http://localhost:3000 est démarré puis réessayez.';
                grid.replaceChildren(failure);
                return;
            }
        }

        state.products = products;
        state.productsById = new Map(products.map((p) => [Number(p.id), p]));
        syncCartWithStock();

        grid.replaceChildren();
        if (products.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'shop-catalog-status';
            empty.textContent = 'Aucun article n’est disponible pour le moment.';
            grid.appendChild(empty);
            updateCategoryCounts();
            return;
        }
        products.forEach((product) => {
            grid.appendChild(renderProductCard(product));
        });
        updateCategoryCounts();
        applyFilters();
        updateCartUI();
    }

    async function loadPaymentMethods() {
        try {
            const response = await fetch(`${API_URL}/shop/payment-methods`);
            if (!response.ok) return;
            const data = await response.json();
            if (Array.isArray(data.methods) && data.methods.length > 0) {
                state.paymentMethods = data.methods;
            }
            if (Number.isInteger(data.delivery_fee_gnf) && data.delivery_fee_gnf >= 0) {
                state.deliveryFeeGnf = data.delivery_fee_gnf;
            }
            const feeBadge = document.getElementById('deliveryFeeBadge');
            if (feeBadge) feeBadge.textContent = money(state.deliveryFeeGnf);
        } catch {
            // Utilise la configuration par défaut si hors ligne
        }
    }

    function wireEvents() {
        document.querySelectorAll('#category-tabs .category-btn').forEach((tab) => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('#category-tabs .category-btn').forEach((t) => t.classList.remove('active'));
                tab.classList.add('active');
                applyFilters();
            });
        });

        const searchInput = document.getElementById('shopSearchInput');
        if (searchInput) searchInput.addEventListener('input', applyFilters);

        const sortSelect = document.getElementById('shopSortSelect');
        if (sortSelect) sortSelect.addEventListener('change', applyFilters);

        const inStockToggle = document.getElementById('shopInStockOnly');
        if (inStockToggle) inStockToggle.addEventListener('change', applyFilters);

        document.querySelectorAll('[data-open-cart]').forEach((btn) => btn.addEventListener('click', openCartDrawer));
        document.querySelectorAll('[data-close-cart]').forEach((btn) => btn.addEventListener('click', closeCartDrawer));
        document.getElementById('shopCartBackdrop')?.addEventListener('click', closeCartDrawer);

        document.getElementById('shopCartClearBtn')?.addEventListener('click', () => {
            state.cart = [];
            saveCartToStorage();
            updateCartUI();
            notify('Panier vidé.', 'info');
        });

        document.getElementById('shopCartCheckoutBtn')?.addEventListener('click', openCheckoutModal);
        document.querySelectorAll('[data-close-checkout]').forEach((btn) => btn.addEventListener('click', closeCheckoutModal));

        document.querySelectorAll('[data-delivery-choice]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.selectedDeliveryMode = btn.dataset.deliveryChoice === 'delivery' ? 'delivery' : 'pickup';
                document.querySelectorAll('[data-delivery-choice]').forEach((other) => {
                    const active = other === btn;
                    other.classList.toggle('selected', active);
                    other.setAttribute('aria-pressed', active ? 'true' : 'false');
                });
                updateCheckoutTotals();
            });
        });

        const gpsBtn = document.getElementById('checkoutGpsBtn');
        if (gpsBtn) {
            gpsBtn.addEventListener('click', () => {
                const status = document.getElementById('checkoutGpsStatus');
                if (!navigator.geolocation) {
                    if (status) status.textContent = 'La géolocalisation n’est pas disponible sur cet appareil.';
                    return;
                }
                if (status) status.textContent = 'Localisation en cours…';
                navigator.geolocation.getCurrentPosition(
                    (pos) => {
                        state.deliveryCoordinates = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                        if (status) status.textContent = `Position enregistrée (${state.deliveryCoordinates.lat.toFixed(4)}, ${state.deliveryCoordinates.lng.toFixed(4)}).`;
                    },
                    () => {
                        if (status) status.textContent = 'Impossible de récupérer votre position. Saisissez votre quartier/adresse.';
                    }
                );
            });
        }

        const checkoutForm = document.getElementById('shopCheckoutForm');
        if (checkoutForm) {
            checkoutForm.addEventListener('submit', async (event) => {
                event.preventDefault();
                const errorBox = document.getElementById('checkoutErrorBox');
                const submitBtn = document.getElementById('checkoutSubmitBtn');
                if (errorBox) {
                    errorBox.hidden = true;
                    errorBox.textContent = '';
                }

                const payload = {
                    customer_name: document.getElementById('checkoutName').value.trim(),
                    customer_phone: document.getElementById('checkoutPhone').value.trim(),
                    customer_email: document.getElementById('checkoutEmail').value.trim(),
                    delivery_mode: state.selectedDeliveryMode,
                    delivery_address: document.getElementById('checkoutAddress').value.trim(),
                    delivery_coordinates: state.deliveryCoordinates,
                    payment_method: state.selectedPaymentMethod,
                    payment_reference: document.getElementById('checkoutPaymentRef').value.trim(),
                    payment_note: document.getElementById('checkoutNote').value.trim(),
                    items: state.cart
                };

                const origText = submitBtn.innerHTML;
                submitBtn.disabled = true;
                submitBtn.textContent = 'Validation en cours…';

                try {
                    const response = await fetch(`${API_URL}/orders`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            ...authHeaders()
                        },
                        body: JSON.stringify(payload)
                    });
                    const data = await response.json();
                    if (!response.ok) throw new Error(data.message || 'Impossible d’enregistrer la commande.');

                    state.cart = [];
                    saveCartToStorage();
                    updateCartUI();
                    renderOrderConfirmation(data.order, data.payment_instructions);
                    notify(data.message, 'success');
                    await loadProducts();
                } catch (error) {
                    if (errorBox) {
                        errorBox.hidden = false;
                        errorBox.textContent = error.message;
                    }
                    notify(error.message, 'error');
                } finally {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = origText;
                }
            });
        }

        document.getElementById('confirmCopyOrderBtn')?.addEventListener('click', async () => {
            const num = state.lastCreatedOrder?.order_number;
            if (!num) return;
            try {
                await navigator.clipboard.writeText(num);
                notify(`Numéro ${num} copié !`, 'success');
            } catch {
                notify(`Numéro de commande : ${num}`, 'info');
            }
        });

        document.getElementById('confirmTrackOrderBtn')?.addEventListener('click', () => {
            const order = state.lastCreatedOrder;
            closeCheckoutModal();
            if (order) openTrackModal(order.order_number, order.customer_phone);
        });

        document.querySelectorAll('[data-open-track]').forEach((btn) => btn.addEventListener('click', () => openTrackModal()));
        document.querySelectorAll('[data-close-track]').forEach((btn) => btn.addEventListener('click', closeTrackModal));

        document.getElementById('shopTrackForm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const status = document.getElementById('trackOrderStatus');
            const result = document.getElementById('trackOrderResult');
            if (status) status.textContent = 'Recherche en cours…';
            if (result) result.hidden = true;

            const orderNumber = document.getElementById('trackOrderNumber').value.trim();
            const phone = document.getElementById('trackOrderPhone').value.trim();

            try {
                const params = new URLSearchParams({ order_number: orderNumber, phone });
                const response = await fetch(`${API_URL}/orders/track?${params.toString()}`);
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || 'Commande introuvable.');
                if (status) status.textContent = '';
                renderTrackedOrder(data.order);
            } catch (error) {
                if (status) status.textContent = error.message;
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                closeCartDrawer();
                closeCheckoutModal();
                closeTrackModal();
            }
        });
    }

    document.addEventListener('DOMContentLoaded', async () => {
        if (!document.getElementById('product-list')) return;
        wireEvents();
        loadPaymentMethods();
        await checkAdminSession();
        renderAdminToolbar();
        loadProducts();
    });

    window.FadyShop = {
        reloadCatalog: loadProducts,
        openCartDrawer,
        openTrackModal,
        PAYMENT_STATUS_LABELS,
        DELIVERY_STATUS_LABELS,
        ORDER_STATUS_LABELS
    };
})();
