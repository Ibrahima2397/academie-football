const assert = require('node:assert/strict');
const test = require('node:test');

const {
    normalizeEmail,
    isValidEmail,
    isValidPassword,
    isSafeText
} = require('../lib/security');

test('normalise et valide les adresses email', () => {
    assert.equal(normalizeEmail('  Joueur@Example.COM  '), 'joueur@example.com');
    assert.equal(isValidEmail('joueur@example.com'), true);
    assert.equal(isValidEmail('joueur@invalid'), false);
    assert.equal(isValidEmail('adresse avec espaces@example.com'), false);
});

test('exige un mot de passe professionnel', () => {
    assert.equal(isValidPassword('MotDePasse123!'), true);
    assert.equal(isValidPassword('motdepasse123!'), false);
    assert.equal(isValidPassword('MOTDEPASSE123!'), false);
    assert.equal(isValidPassword('MotDePasse!'), false);
    assert.equal(isValidPassword('Court1!'), false);
});

test('rejette les textes dangereux ou trop longs', () => {
    assert.equal(isSafeText('Nom valide', 100), true);
    assert.equal(isSafeText('Texte<script>', 100), false);
    assert.equal(isSafeText('ligne1\nligne2', 100), false);
    assert.equal(isSafeText('', 100), false);
    assert.equal(isSafeText('a'.repeat(101), 100), false);
});
