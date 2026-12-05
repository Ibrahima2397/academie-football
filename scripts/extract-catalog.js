const fs = require('fs');
const path = require('path');

const htmlPath = path.join(__dirname, '..', 'html', 'boutique.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const parts = html.split('<div class="product-card"').slice(1);

const products = parts.map((part, index) => {
    const category = (part.match(/data-category="([^"]+)"/) || [])[1];
    const badgeStyle = (part.match(/product-badge\s+([a-z]+)/) || [])[1] || '';
    const badge = ((part.match(/product-badge[^>]*>([^<]+)/) || [])[1] || '').trim();
    const image = (part.match(/<img src="([^"]+)"/) || [])[1] || '';
    const brand = ((part.match(/brand-tag">([^<]+)/) || [])[1] || '').trim();
    const name = ((part.match(/<h4>([^<]+)<\/h4>/) || [])[1] || '').trim();
    const description = ((part.match(/<h4>[^<]+<\/h4>\s*<p>([^<]*)<\/p>/) || [])[1] || '').trim();
    const sizes = [...part.matchAll(/size-tag">([^<]+)/g)].map((match) => match[1].trim());
    const priceText = (part.match(/product-price">([^<]+)/) || [])[1] || '';
    const price = Math.round(Number(priceText.replace(/[^0-9,.]/g, '').replace(',', '.')));
    if (!name || !category || !Number.isFinite(price)) {
        throw new Error(`Article illisible à l’index ${index}`);
    }
    return {
        sort_order: index + 1,
        category,
        badge_style: badgeStyle,
        badge,
        image_url: image,
        brand,
        name,
        description,
        sizes,
        price_gnf: price
    };
});

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'catalog-seed.json'), JSON.stringify(products, null, 2));

const start = html.indexOf('<div id="product-list"');
const endMarker = '        <section class="shop-features-section"';
const end = html.indexOf(endMarker);
if (start < 0 || end < 0) throw new Error('Balises du catalogue introuvables');

const replacement = `<div id="product-list" class="product-list grid">
                <p class="shop-catalog-status">Chargement du catalogue…</p>
            </div>
        </section>

`;

const nextHtml = html.slice(0, start) + replacement + html.slice(end);
fs.writeFileSync(htmlPath, nextHtml);
console.log(`Articles extraits : ${products.length}`);
