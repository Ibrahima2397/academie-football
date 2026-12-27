(function() {
    'use strict';

    const CATEGORY_LABELS = {
        'equipements-joueur': 'Tenues & Crampons',
        gardien: 'Gardien',
        ballons: 'Ballons',
        entrainement: 'Entraînement',
        terrain: 'Terrain',
        accessoires: 'Accessoires'
    };

    const PAYMENT_STATUS_LABELS = {
        en_attente: 'En attente',
        en_verification: 'À vérifier',
        paye: 'Payé',
        refuse: 'Refusé',
        rembourse: 'Remboursé'
    };

    const DELIVERY_STATUS_LABELS = {
        en_preparation: 'En préparation',
        prete_retrait: 'Prête retrait',
        en_livraison: 'En livraison',
        livree: 'Livrée',
        annulee: 'Annulée'
    };

    const ORDER_STATUS_LABELS = {
        nouvelle: 'Nouvelle',
        confirmee: 'Confirmée',
        expediee: 'Expédiée / Prête',
        terminee: 'Terminée',
        annulee: 'Annulée'
    };

    const adminState = {
        orders: [],
        products: [],
        summary: null,
        editingOrderId: null,
        editingProductId: null
    };

    function money(value) {
        if (typeof formatGnf === 'function') return formatGnf(value);
        const amount = Number(value);
        if (!Number.isInteger(amount) || amount < 0) return '—';
        return `${new Intl.NumberFormat('fr-FR').format(amount)} GNF`;
    }

    function notify(message, type = 'info') {
        if (typeof showAlert === 'function') showAlert(message, type);
    }

    function formatDate(dateString) {
        if (!dateString) return '—';
        const d = new Date(dateString.includes('T') ? dateString : `${dateString.replace(' ', 'T')}Z`);
        if (Number.isNaN(d.getTime())) return dateString;
        return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }

    function renderSummary(summary) {
        if (!summary) return;
        const set = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = String(val);
        };
        set('shopKpiTotalOrders', summary.total_orders);
        set('shopKpiPendingPayments', summary.pending_payments);
        set('shopKpiRevenue', money(summary.revenue_paid_gnf));
        set('shopKpiToDeliver', summary.to_deliver);
        set('shopKpiLowStock', `${summary.low_stock_products} faibles / ${summary.out_of_stock_products} ruptures`);
    }

    function renderOrdersTable() {
        const tbody = document.getElementById('adminShopOrdersBody');
        if (!tbody) return;

        const search = (document.getElementById('adminOrderSearch')?.value || '').toLowerCase().trim();
        const paymentFilter = document.getElementById('adminOrderPaymentFilter')?.value || 'all';
        const deliveryFilter = document.getElementById('adminOrderDeliveryFilter')?.value || 'all';

        const filtered = adminState.orders.filter((order) => {
            if (paymentFilter !== 'all' && order.payment_status !== paymentFilter) return false;
            if (deliveryFilter !== 'all' && order.delivery_status !== deliveryFilter) return false;
            if (search) {
                const hay = `${order.order_number} ${order.customer_name} ${order.customer_phone} ${order.payment_reference}`.toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        tbody.replaceChildren();
        if (filtered.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 7;
            td.className = 'text-center';
            td.textContent = 'Aucune commande ne correspond à vos filtres.';
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        filtered.forEach((order) => {
            const tr = document.createElement('tr');

            const numTd = document.createElement('td');
            const numStrong = document.createElement('strong');
            numStrong.textContent = order.order_number;
            const dateSmall = document.createElement('small');
            dateSmall.className = 'table-subtext';
            dateSmall.textContent = formatDate(order.created_at);
            numTd.append(numStrong, dateSmall);

            const custTd = document.createElement('td');
            const custName = document.createElement('strong');
            custName.textContent = order.customer_name;
            const custPhone = document.createElement('small');
            custPhone.className = 'table-subtext';
            custPhone.textContent = order.customer_phone;
            custTd.append(custName, custPhone);

            const itemsTd = document.createElement('td');
            const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
            const itemsTitle = document.createElement('span');
            itemsTitle.textContent = `${count} article${count > 1 ? 's' : ''}`;
            const firstItem = document.createElement('small');
            firstItem.className = 'table-subtext';
            firstItem.textContent = order.items.slice(0, 2).map((i) => `${i.quantity}× ${i.product_name}`).join(', ');
            itemsTd.append(itemsTitle, firstItem);

            const payTd = document.createElement('td');
            const payBadge = document.createElement('span');
            payBadge.className = `order-status-pill is-${order.payment_status}`;
            payBadge.textContent = PAYMENT_STATUS_LABELS[order.payment_status] || order.payment_status;
            const payMethod = document.createElement('small');
            payMethod.className = 'table-subtext';
            payMethod.textContent = `${order.payment_method_label}${order.payment_reference ? ` · ${order.payment_reference}` : ''}`;
            payTd.append(payBadge, payMethod);

            const delivTd = document.createElement('td');
            const delivBadge = document.createElement('span');
            delivBadge.className = `order-status-pill is-${order.delivery_status}`;
            delivBadge.textContent = DELIVERY_STATUS_LABELS[order.delivery_status] || order.delivery_status;
            const delivMode = document.createElement('small');
            delivMode.className = 'table-subtext';
            delivMode.textContent = order.delivery_mode === 'delivery' ? 'Livraison' : 'Retrait';
            delivTd.append(delivBadge, delivMode);

            const totalTd = document.createElement('td');
            const totalStrong = document.createElement('strong');
            totalStrong.textContent = money(order.total_gnf);
            totalTd.appendChild(totalStrong);

            const actionTd = document.createElement('td');
            const manageBtn = document.createElement('button');
            manageBtn.type = 'button';
            manageBtn.className = 'btn-secondary btn-sm';
            manageBtn.textContent = 'Gérer';
            manageBtn.addEventListener('click', () => openOrderModal(order));
            actionTd.appendChild(manageBtn);

            tr.append(numTd, custTd, itemsTd, payTd, delivTd, totalTd, actionTd);
            tbody.appendChild(tr);
        });
    }

    function openOrderModal(order) {
        adminState.editingOrderId = order.id;
        const panel = document.getElementById('adminOrderEditCard');
        if (!panel) return;
        panel.hidden = false;

        document.getElementById('adminEditOrderTitle').textContent = `Commande ${order.order_number} — ${order.customer_name}`;
        document.getElementById('adminEditOrderMeta').textContent = `${order.customer_phone}${order.customer_email ? ` · ${order.customer_email}` : ''} · ${order.delivery_mode === 'delivery' ? 'Livraison' : 'Retrait'} : ${order.delivery_address}`;
        document.getElementById('adminEditOrderPayInfo').textContent = `${order.payment_method_label}${order.payment_reference ? ` · Réf. ${order.payment_reference}` : ' · Aucune référence saisie'}`;

        const gpsEl = document.getElementById('adminEditOrderGps');
        if (gpsEl) {
            gpsEl.replaceChildren();
            if (order.delivery_coordinates && Number.isFinite(order.delivery_coordinates.lat)) {
                const link = document.createElement('a');
                link.href = `https://www.google.com/maps?q=${order.delivery_coordinates.lat},${order.delivery_coordinates.lng}`;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                link.textContent = 'Ouvrir la position GPS sur Google Maps';
                gpsEl.appendChild(link);
            }
        }

        const list = document.getElementById('adminEditOrderItems');
        list.replaceChildren();
        order.items.forEach((item) => {
            const li = document.createElement('li');
            const name = document.createElement('span');
            name.textContent = `${item.quantity}× ${item.product_name}${item.size ? ` (Taille ${item.size})` : ''}`;
            const lineTotal = document.createElement('strong');
            lineTotal.textContent = money(item.line_total_gnf);
            li.append(name, lineTotal);
            list.appendChild(li);
        });
        document.getElementById('adminEditOrderTotal').textContent = `Total : ${money(order.total_gnf)} (Sous-total ${money(order.subtotal_gnf)} + livraison ${money(order.delivery_fee_gnf)})`;

        document.getElementById('adminEditOrderPaymentStatus').value = order.payment_status;
        document.getElementById('adminEditOrderDeliveryStatus').value = order.delivery_status;
        document.getElementById('adminEditOrderStatus').value = order.order_status;
        document.getElementById('adminEditOrderNotes').value = order.admin_notes || '';
        document.getElementById('adminOrderEditFeedback').textContent = '';

        panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function renderProductsTable() {
        const tbody = document.getElementById('adminShopProductsBody');
        if (!tbody) return;

        const search = (document.getElementById('adminProductSearch')?.value || '').toLowerCase().trim();
        const catFilter = document.getElementById('adminProductCategoryFilter')?.value || 'all';
        const stockFilter = document.getElementById('adminProductStockFilter')?.value || 'all';

        const filtered = adminState.products.filter((product) => {
            if (catFilter !== 'all' && product.category !== catFilter) return false;
            if (stockFilter === 'low' && !(product.stock_quantity > 0 && product.stock_quantity <= 5)) return false;
            if (stockFilter === 'out' && product.stock_quantity !== 0) return false;
            if (search) {
                const hay = `${product.name} ${product.brand} ${CATEGORY_LABELS[product.category] || ''}`.toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        tbody.replaceChildren();
        if (filtered.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 6;
            td.className = 'text-center';
            td.textContent = 'Aucun produit trouvé.';
            tr.appendChild(td);
            tbody.appendChild(tr);
            return;
        }

        filtered.forEach((product) => {
            const tr = document.createElement('tr');

            const nameTd = document.createElement('td');
            const nameWrap = document.createElement('div');
            nameWrap.className = 'admin-prod-cell';
            if (product.image_url) {
                const thumb = document.createElement('img');
                thumb.src = product.image_url;
                thumb.alt = product.name;
                thumb.className = 'admin-prod-thumb';
                thumb.loading = 'lazy';
                nameWrap.appendChild(thumb);
            }
            const nameMeta = document.createElement('div');
            const nameStrong = document.createElement('strong');
            nameStrong.textContent = product.name;
            const brandSmall = document.createElement('small');
            brandSmall.className = 'table-subtext';
            brandSmall.textContent = product.brand || 'Sans marque';
            nameMeta.append(nameStrong, brandSmall);
            nameWrap.appendChild(nameMeta);
            nameTd.appendChild(nameWrap);

            const catTd = document.createElement('td');
            catTd.textContent = CATEGORY_LABELS[product.category] || product.category;

            const priceTd = document.createElement('td');
            const priceStrong = document.createElement('strong');
            priceStrong.textContent = money(product.price_gnf);
            priceTd.appendChild(priceStrong);

            const stockTd = document.createElement('td');
            const stockWrap = document.createElement('div');
            stockWrap.className = 'admin-stock-stepper';

            const stockMinus = document.createElement('button');
            stockMinus.type = 'button';
            stockMinus.className = 'stock-step-btn';
            stockMinus.textContent = '−';
            stockMinus.setAttribute('aria-label', `Diminuer le stock de ${product.name}`);
            stockMinus.disabled = product.stock_quantity <= 0;

            const stockBadge = document.createElement('span');
            stockBadge.className = 'product-stock-badge';
            if (product.stock_quantity <= 0) {
                stockBadge.classList.add('is-out');
                stockBadge.textContent = 'Rupture (0)';
            } else if (product.stock_quantity <= 5) {
                stockBadge.classList.add('is-low');
                stockBadge.textContent = `Faible (${product.stock_quantity})`;
            } else {
                stockBadge.classList.add('is-in');
                stockBadge.textContent = `${product.stock_quantity}`;
            }

            const stockPlus = document.createElement('button');
            stockPlus.type = 'button';
            stockPlus.className = 'stock-step-btn';
            stockPlus.textContent = '+';
            stockPlus.setAttribute('aria-label', `Augmenter le stock de ${product.name}`);

            const adjustStock = async (delta) => {
                const nextStock = Math.max(0, Math.min(100000, product.stock_quantity + delta));
                stockMinus.disabled = true;
                stockPlus.disabled = true;
                try {
                    const res = await fetch(`${API_URL}/admin/products/${product.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', ...authHeaders() },
                        body: JSON.stringify({ stock_quantity: nextStock })
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.message || 'Impossible de modifier le stock.');
                    await refreshShopAdmin();
                } catch (error) {
                    notify(error.message, 'error');
                    stockMinus.disabled = product.stock_quantity <= 0;
                    stockPlus.disabled = false;
                }
            };

            stockMinus.addEventListener('click', () => adjustStock(-1));
            stockPlus.addEventListener('click', () => adjustStock(1));
            stockWrap.append(stockMinus, stockBadge, stockPlus);
            stockTd.appendChild(stockWrap);

            const visTd = document.createElement('td');
            const visBadge = document.createElement('span');
            visBadge.className = `order-status-pill ${product.is_active ? 'is-paye' : 'is-annulee'}`;
            visBadge.textContent = product.is_active ? 'Visible' : 'Masqué';
            visTd.appendChild(visBadge);

            const actTd = document.createElement('td');
            const wrap = document.createElement('div');
            wrap.className = 'admin-row-actions';

            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'btn-secondary btn-sm';
            editBtn.textContent = 'Modifier';
            editBtn.addEventListener('click', () => openProductForm(product));

            const toggleBtn = document.createElement('button');
            toggleBtn.type = 'button';
            toggleBtn.className = 'btn-secondary btn-sm';
            toggleBtn.textContent = product.is_active ? 'Masquer' : 'Afficher';
            toggleBtn.addEventListener('click', async () => {
                toggleBtn.disabled = true;
                try {
                    const res = await fetch(`${API_URL}/admin/products/${product.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json', ...authHeaders() },
                        body: JSON.stringify({ is_active: !product.is_active })
                    });
                    const data = await res.json();
                    if (!res.ok) throw new Error(data.message || 'Échec de mise à jour.');
                    notify(data.message, 'success');
                    await refreshShopAdmin();
                } catch (error) {
                    notify(error.message, 'error');
                } finally {
                    toggleBtn.disabled = false;
                }
            });

            wrap.append(editBtn, toggleBtn);
            actTd.appendChild(wrap);
            tr.append(nameTd, catTd, priceTd, stockTd, visTd, actTd);
            tbody.appendChild(tr);
        });
    }

    function updateProductImagePreview(src) {
        const preview = document.getElementById('adminProdImagePreview');
        const removeBtn = document.getElementById('adminProdRemovePhotoBtn');
        if (!preview) return;
        if (src) {
            preview.src = src;
            preview.hidden = false;
            if (removeBtn) removeBtn.hidden = !adminState.editingProductId;
        } else {
            preview.removeAttribute('src');
            preview.hidden = true;
            if (removeBtn) removeBtn.hidden = true;
        }
    }

    function openProductForm(product = null) {
        const card = document.getElementById('adminProductFormCard');
        const heading = document.getElementById('adminProductFormTitle');
        const deleteBtn = document.getElementById('adminProductDeleteBtn');
        const photoInput = document.getElementById('adminProdPhotoFile');
        if (!card) return;

        card.hidden = false;
        adminState.editingProductId = product ? product.id : null;
        if (heading) heading.textContent = product ? `Modifier : ${product.name}` : 'Ajouter un nouveau produit';
        if (deleteBtn) deleteBtn.hidden = !product;
        if (photoInput) photoInput.value = '';

        document.getElementById('adminProdName').value = product ? product.name : '';
        document.getElementById('adminProdBrand').value = product ? product.brand : '';
        document.getElementById('adminProdCategory').value = product ? product.category : 'equipements-joueur';
        document.getElementById('adminProdPrice').value = product ? String(product.price_gnf) : '';
        document.getElementById('adminProdStock').value = product ? String(product.stock_quantity) : '20';
        document.getElementById('adminProdSizes').value = product && Array.isArray(product.sizes) ? product.sizes.join(', ') : '';
        document.getElementById('adminProdImage').value = product ? product.image_url : '';
        document.getElementById('adminProdBadge').value = product ? product.badge : '';
        const badgeStyleInput = document.getElementById('adminProdBadgeStyle');
        if (badgeStyleInput) badgeStyleInput.value = product ? (product.badge_style || '') : '';
        document.getElementById('adminProdDesc').value = product ? product.description : '';
        document.getElementById('adminProdActive').checked = product ? Boolean(product.is_active) : true;
        document.getElementById('adminProductFormStatus').textContent = '';
        updateProductImagePreview(product ? product.image_url : '');

        card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    async function refreshShopAdmin() {
        try {
            const [ordersRes, productsRes] = await Promise.all([
                fetch(`${API_URL}/admin/orders`, { headers: authHeaders() }),
                fetch(`${API_URL}/admin/products`, { headers: authHeaders() })
            ]);
            if (ordersRes.ok) {
                const ordersData = await ordersRes.json();
                adminState.orders = ordersData.orders || [];
                adminState.summary = ordersData.summary || null;
                renderSummary(adminState.summary);
                renderOrdersTable();
            }
            if (productsRes.ok) {
                adminState.products = await productsRes.json();
                renderProductsTable();
            }
        } catch (error) {
            console.error('Échec du chargement de la gestion boutique:', error);
            notify('Impossible de charger les données de la boutique.', 'error');
        }
    }

    function wireSubTabs() {
        document.querySelectorAll('[data-shop-subtab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const target = btn.dataset.shopSubtab;
                document.querySelectorAll('[data-shop-subtab]').forEach((b) => b.classList.toggle('active', b === btn));
                document.getElementById('adminShopOrdersPanel').hidden = target !== 'orders';
                document.getElementById('adminShopProductsPanel').hidden = target !== 'products';
            });
        });
    }

    function wireEvents() {
        wireSubTabs();

        ['adminOrderSearch', 'adminOrderPaymentFilter', 'adminOrderDeliveryFilter'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener(id === 'adminOrderSearch' ? 'input' : 'change', renderOrdersTable);
        });
        ['adminProductSearch', 'adminProductCategoryFilter', 'adminProductStockFilter'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener(id === 'adminProductSearch' ? 'input' : 'change', renderProductsTable);
        });

        document.getElementById('adminShopRefreshBtn')?.addEventListener('click', refreshShopAdmin);
        document.getElementById('adminNewProductBtn')?.addEventListener('click', () => openProductForm(null));
        document.getElementById('adminProductCancelBtn')?.addEventListener('click', () => {
            document.getElementById('adminProductFormCard').hidden = true;
        });
        document.getElementById('adminOrderEditCancelBtn')?.addEventListener('click', () => {
            document.getElementById('adminOrderEditCard').hidden = true;
        });

        document.getElementById('adminOrderEditForm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (!adminState.editingOrderId) return;
            const feedback = document.getElementById('adminOrderEditFeedback');
            feedback.textContent = 'Enregistrement…';
            try {
                const response = await fetch(`${API_URL}/admin/orders/${adminState.editingOrderId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', ...authHeaders() },
                    body: JSON.stringify({
                        payment_status: document.getElementById('adminEditOrderPaymentStatus').value,
                        delivery_status: document.getElementById('adminEditOrderDeliveryStatus').value,
                        order_status: document.getElementById('adminEditOrderStatus').value,
                        admin_notes: document.getElementById('adminEditOrderNotes').value.trim()
                    })
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.message || 'Échec de la mise à jour.');
                feedback.textContent = result.message;
                notify(result.message, 'success');
                await refreshShopAdmin();
            } catch (error) {
                feedback.textContent = error.message;
                notify(error.message, 'error');
            }
        });

        document.getElementById('adminProdPhotoFile')?.addEventListener('change', (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => updateProductImagePreview(String(reader.result || ''));
            reader.readAsDataURL(file);
        });

        document.getElementById('adminProdImage')?.addEventListener('input', (event) => {
            const photoFile = document.getElementById('adminProdPhotoFile')?.files?.[0];
            if (!photoFile) updateProductImagePreview(event.target.value.trim());
        });

        document.getElementById('adminProdRemovePhotoBtn')?.addEventListener('click', async () => {
            if (!adminState.editingProductId) return;
            const status = document.getElementById('adminProductFormStatus');
            status.textContent = 'Suppression de la photo…';
            try {
                const res = await fetch(`${API_URL}/admin/products/${adminState.editingProductId}/image`, {
                    method: 'DELETE',
                    headers: authHeaders()
                });
                const result = await res.json();
                if (!res.ok) throw new Error(result.message || 'Impossible de retirer la photo.');
                document.getElementById('adminProdImage').value = '';
                document.getElementById('adminProdPhotoFile').value = '';
                updateProductImagePreview('');
                status.textContent = result.message;
                notify(result.message, 'success');
                await refreshShopAdmin();
            } catch (error) {
                status.textContent = error.message;
                notify(error.message, 'error');
            }
        });

        document.getElementById('adminProductForm')?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const status = document.getElementById('adminProductFormStatus');
            status.textContent = 'Enregistrement…';

            const payload = {
                name: document.getElementById('adminProdName').value.trim(),
                brand: document.getElementById('adminProdBrand').value.trim(),
                category: document.getElementById('adminProdCategory').value,
                price_gnf: Number(document.getElementById('adminProdPrice').value),
                stock_quantity: Number(document.getElementById('adminProdStock').value),
                sizes: document.getElementById('adminProdSizes').value.trim(),
                image_url: document.getElementById('adminProdImage').value.trim(),
                badge: document.getElementById('adminProdBadge').value.trim(),
                badge_style: document.getElementById('adminProdBadgeStyle')?.value || '',
                description: document.getElementById('adminProdDesc').value.trim(),
                is_active: document.getElementById('adminProdActive').checked
            };

            const isEdit = Boolean(adminState.editingProductId);
            const url = isEdit
                ? `${API_URL}/admin/products/${adminState.editingProductId}`
                : `${API_URL}/admin/products`;

            try {
                const response = await fetch(url, {
                    method: isEdit ? 'PUT' : 'POST',
                    headers: { 'Content-Type': 'application/json', ...authHeaders() },
                    body: JSON.stringify(payload)
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.message || 'Impossible d’enregistrer le produit.');

                const savedProductId = isEdit ? adminState.editingProductId : result.productId;
                const photoFile = document.getElementById('adminProdPhotoFile')?.files?.[0];
                let finalMessage = result.message;

                if (photoFile && savedProductId) {
                    const formData = new FormData();
                    formData.append('photo', photoFile);
                    const uploadRes = await fetch(`${API_URL}/admin/products/${savedProductId}/image`, {
                        method: 'POST',
                        headers: authHeaders(),
                        body: formData
                    });
                    const uploadData = await uploadRes.json();
                    if (!uploadRes.ok) throw new Error(uploadData.message || 'Produit enregistré, mais la photo n’a pas pu être téléversée.');
                    document.getElementById('adminProdImage').value = uploadData.image_url;
                    document.getElementById('adminProdPhotoFile').value = '';
                    updateProductImagePreview(uploadData.image_url);
                    finalMessage = `${result.message} Photo enregistrée.`;
                }

                status.textContent = finalMessage;
                notify(finalMessage, 'success');
                await refreshShopAdmin();
                if (!isEdit) document.getElementById('adminProductFormCard').hidden = true;
            } catch (error) {
                status.textContent = error.message;
                notify(error.message, 'error');
            }
        });

        document.getElementById('adminProductDeleteBtn')?.addEventListener('click', async () => {
            if (!adminState.editingProductId) return;
            if (!window.confirm('Supprimer ou archiver cet article du catalogue ?')) return;
            try {
                const response = await fetch(`${API_URL}/admin/products/${adminState.editingProductId}`, {
                    method: 'DELETE',
                    headers: authHeaders()
                });
                const result = await response.json();
                if (!response.ok) throw new Error(result.message || 'Impossible de supprimer cet article.');
                notify(result.message, 'success');
                document.getElementById('adminProductFormCard').hidden = true;
                await refreshShopAdmin();
            } catch (error) {
                notify(error.message, 'error');
            }
        });
    }

    window.initShopManagement = async (role) => {
        if (role !== 'admin') return;
        wireEvents();
        await refreshShopAdmin();

        const params = new URLSearchParams(window.location.search);
        if (params.get('sub') === 'products') {
            document.querySelector('[data-shop-subtab="products"]')?.click();
        }
        const editProductId = Number(params.get('editProduct'));
        if (Number.isSafeInteger(editProductId) && editProductId > 0) {
            document.querySelector('[data-shop-subtab="products"]')?.click();
            const found = adminState.products.find((p) => Number(p.id) === editProductId);
            if (found) openProductForm(found);
        } else if (params.get('newProduct') === '1') {
            document.querySelector('[data-shop-subtab="products"]')?.click();
            openProductForm(null);
        }
    };
})();
