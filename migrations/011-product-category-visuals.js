function run(db, sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, (error) => error ? reject(error) : resolve());
    });
}

const PRODUCT_VISUALS = [
    {
        "name": "Crampons Nike Zoom Mercurial Superfly 9",
        "image_url": "/images/produits/01-crampons-nike-zoom-mercurial-superfly-9.svg"
    },
    {
        "name": "Maillot domicile Académie FADY",
        "image_url": "/images/produits/02-maillot-domicile-academie-fady.svg"
    },
    {
        "name": "Set Short & Chaussettes Match",
        "image_url": "/images/produits/03-set-short-chaussettes-match.svg"
    },
    {
        "name": "Protège-Tibias Carbone Ultra-Léger",
        "image_url": "/images/produits/04-protege-tibias-carbone-ultra-leger.svg"
    },
    {
        "name": "Crampons Adidas Predator Elite FG",
        "image_url": "/images/produits/05-crampons-adidas-predator-elite-fg.svg"
    },
    {
        "name": "Maillot Extérieur Académie FADY 2026",
        "image_url": "/images/produits/06-maillot-exterieur-academie-fady-2026.svg"
    },
    {
        "name": "Crampons Puma Future 7 Ultimate FG",
        "image_url": "/images/produits/07-crampons-puma-future-7-ultimate-fg.svg"
    },
    {
        "name": "Ensemble Survêtement Pro Entraînement",
        "image_url": "/images/produits/08-ensemble-survetement-pro-entrainement.svg"
    },
    {
        "name": "Veste Coupe-Vent Académie Déplacement",
        "image_url": "/images/produits/09-veste-coupe-vent-academie-deplacement.svg"
    },
    {
        "name": "Sous-Maillot Thermique Compression",
        "image_url": "/images/produits/10-sous-maillot-thermique-compression.svg"
    },
    {
        "name": "Gants Gardien Pro Grip Latex 4mm",
        "image_url": "/images/produits/11-gants-gardien-pro-grip-latex-4mm.svg"
    },
    {
        "name": "Maillot Gardien Matelassé Vert Fluo",
        "image_url": "/images/produits/12-maillot-gardien-matelasse-vert-fluo.svg"
    },
    {
        "name": "Pantalon Gardien Protection D3O",
        "image_url": "/images/produits/13-pantalon-gardien-protection-d3o.svg"
    },
    {
        "name": "Gants Adidas Predator Pro Promo",
        "image_url": "/images/produits/14-gants-adidas-predator-pro-promo.svg"
    },
    {
        "name": "Sous-Maillot Rembourré Coudes & Épaules",
        "image_url": "/images/produits/15-sous-maillot-rembourre-coudes-epaules.svg"
    },
    {
        "name": "Casque de Protection Gardien Headgear",
        "image_url": "/images/produits/16-casque-de-protection-gardien-headgear.svg"
    },
    {
        "name": "Nettoyant & Spray Adhérence Gants KeepGrip",
        "image_url": "/images/produits/17-nettoyant-spray-adherence-gants-keepgrip.svg"
    },
    {
        "name": "Gants Junior Rollfinger FADY",
        "image_url": "/images/produits/18-gants-junior-rollfinger-fady.svg"
    },
    {
        "name": "Maillot Gardien Extérieur Jaune Fluo",
        "image_url": "/images/produits/19-maillot-gardien-exterieur-jaune-fluo.svg"
    },
    {
        "name": "Gants Hybride Negative Cut Elite",
        "image_url": "/images/produits/20-gants-hybride-negative-cut-elite.svg"
    },
    {
        "name": "Ballon de match",
        "image_url": "/images/produits/21-ballon-de-match.svg"
    },
    {
        "name": "Ballon d'Entraînement TPU Résistant",
        "image_url": "/images/produits/22-ballon-d-entrainement-tpu-resistant.svg"
    },
    {
        "name": "Ballon Futsal Indoor Control Pro",
        "image_url": "/images/produits/23-ballon-futsal-indoor-control-pro.svg"
    },
    {
        "name": "Ballon Beach Soccer Léger Soft-Touch",
        "image_url": "/images/produits/24-ballon-beach-soccer-leger-soft-touch.svg"
    },
    {
        "name": "Ballon Mini Technique Touch & Skill",
        "image_url": "/images/produits/25-ballon-mini-technique-touch-skill.svg"
    },
    {
        "name": "Pack 5 Ballons Entraînement Club",
        "image_url": "/images/produits/26-pack-5-ballons-entrainement-club.svg"
    },
    {
        "name": "Ballon Rétro Cuir Tradition FADY",
        "image_url": "/images/produits/27-ballon-retro-cuir-tradition-fady.svg"
    },
    {
        "name": "Ballon Réflecteur Fluorescent Night Glow",
        "image_url": "/images/produits/28-ballon-reflecteur-fluorescent-night-glow.svg"
    },
    {
        "name": "Ballon FADY Académie Match Pro 2026",
        "image_url": "/images/produits/29-ballon-fady-academie-match-pro-2026.svg"
    },
    {
        "name": "Sac Filet Porte-Ballons (Capacité 12)",
        "image_url": "/images/produits/30-sac-filet-porte-ballons-capacite-12.svg"
    },
    {
        "name": "Kit 50 Coupelles & Plots d'Agilité",
        "image_url": "/images/produits/31-kit-50-coupelles-plots-d-agilite.svg"
    },
    {
        "name": "Échelle de Rythme 6m Vitesse",
        "image_url": "/images/produits/32-echelle-de-rythme-6m-vitesse.svg"
    },
    {
        "name": "Pack 10 Chasubles Respirantes Mesh",
        "image_url": "/images/produits/33-pack-10-chasubles-respirantes-mesh.svg"
    },
    {
        "name": "Haies d'Agilité Réglables (Lot de 6)",
        "image_url": "/images/produits/34-haies-d-agilite-reglables-lot-de-6.svg"
    },
    {
        "name": "Parachute de Vitesse Sprint 54 Pouces",
        "image_url": "/images/produits/35-parachute-de-vitesse-sprint-54-pouces.svg"
    },
    {
        "name": "Mannequins de Coup Franc Gonflables (Paire)",
        "image_url": "/images/produits/36-mannequins-de-coup-franc-gonflables-paire.svg"
    },
    {
        "name": "Élastiques de Résistance Physique (Set de 3)",
        "image_url": "/images/produits/37-elastiques-de-resistance-physique-set-de-3.svg"
    },
    {
        "name": "Mini-Buts Pliables Pop-up (Paire)",
        "image_url": "/images/produits/38-mini-buts-pliables-pop-up-paire.svg"
    },
    {
        "name": "Ceinture d'Entraînement Solo Pass & Control",
        "image_url": "/images/produits/39-ceinture-d-entrainement-solo-pass-control.svg"
    },
    {
        "name": "Élastique de Traction Duo Sprint 3m",
        "image_url": "/images/produits/40-elastique-de-traction-duo-sprint-3m.svg"
    },
    {
        "name": "Filets de But Réglementaire Senior (Paire)",
        "image_url": "/images/produits/41-filets-de-but-reglementaire-senior-paire.svg"
    },
    {
        "name": "Rebondeur Tactique Double Face Pro",
        "image_url": "/images/produits/42-rebondeur-tactique-double-face-pro.svg"
    },
    {
        "name": "Chariot Porte-Ballons à Roulettes Acier",
        "image_url": "/images/produits/43-chariot-porte-ballons-a-roulettes-acier.svg"
    },
    {
        "name": "Piquets d'Agilité Flexibles (Lot de 12)",
        "image_url": "/images/produits/44-piquets-d-agilite-flexibles-lot-de-12.svg"
    },
    {
        "name": "Compresseur Électrique de Ballons 220V",
        "image_url": "/images/produits/45-compresseur-electrique-de-ballons-220v.svg"
    },
    {
        "name": "Mur de Coup Franc 5 Mannequins Acier",
        "image_url": "/images/produits/46-mur-de-coup-franc-5-mannequins-acier.svg"
    },
    {
        "name": "Drapeaux de Touche Arbitre Reflex (Paire)",
        "image_url": "/images/produits/47-drapeaux-de-touche-arbitre-reflex-paire.svg"
    },
    {
        "name": "Tableau Tactique Magnétique Coach 45x30cm",
        "image_url": "/images/produits/48-tableau-tactique-magnetique-coach-45x30cm.svg"
    },
    {
        "name": "Mètre Ruban de Traçage Terrain 50m",
        "image_url": "/images/produits/49-metre-ruban-de-tracage-terrain-50m.svg"
    },
    {
        "name": "Banc de Touche Pliable 6 Places",
        "image_url": "/images/produits/50-banc-de-touche-pliable-6-places.svg"
    },
    {
        "name": "Trousse de Premier Secours & Spray Froid",
        "image_url": "/images/produits/51-trousse-de-premier-secours-spray-froid.svg"
    },
    {
        "name": "Sac à Dos Ergonomique Académie",
        "image_url": "/images/produits/52-sac-a-dos-ergonomique-academie.svg"
    },
    {
        "name": "Gourde Isotherme 1L Inox FADY",
        "image_url": "/images/produits/53-gourde-isotherme-1l-inox-fady.svg"
    },
    {
        "name": "Strap Médical Élastique (Lot de 6)",
        "image_url": "/images/produits/54-strap-medical-elastique-lot-de-6.svg"
    },
    {
        "name": "Bombe de Froid Antalgique 400ml",
        "image_url": "/images/produits/55-bombe-de-froid-antalgique-400ml.svg"
    },
    {
        "name": "Sac de Sport Grand Volume Voyage 80L",
        "image_url": "/images/produits/56-sac-de-sport-grand-volume-voyage-80l.svg"
    },
    {
        "name": "Gel de Massage Chauffant Avant-Effort",
        "image_url": "/images/produits/57-gel-de-massage-chauffant-avant-effort.svg"
    },
    {
        "name": "Porte-Gourdes Pliable + 8 Bouteilles 750ml",
        "image_url": "/images/produits/58-porte-gourdes-pliable-8-bouteilles-750ml.svg"
    },
    {
        "name": "Protège-Tibias Personnalisés FADY",
        "image_url": "/images/produits/59-protege-tibias-personnalises-fady.svg"
    },
    {
        "name": "Chaussettes de Compression Récupération",
        "image_url": "/images/produits/60-chaussettes-de-compression-recuperation.svg"
    }
];

module.exports = {
    version: 11,
    name: 'product-category-visuals',
    async up(db) {
        const columns = await new Promise((resolve, reject) => {
            db.all('PRAGMA table_info(products)', (error, rows) => error ? reject(error) : resolve(rows));
        });
        if (!columns.some((col) => col.name === 'image_url')) return;

        for (const item of PRODUCT_VISUALS) {
            await run(
                db,
                "UPDATE products SET image_url = ?, updated_at = CURRENT_TIMESTAMP WHERE name = ? AND (image_url = '' OR image_url LIKE 'https://images.unsplash.com/%')",
                [item.image_url, item.name]
            );
        }
    }
};
