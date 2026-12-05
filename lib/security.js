const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

function configureSecurity(app) {
    app.disable('x-powered-by');
    app.use(helmet({
        contentSecurityPolicy: false,
        crossOriginResourcePolicy: { policy: 'cross-origin' }
    }));

    const configuredOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);

    if (process.env.NODE_ENV === 'production' && configuredOrigins.length === 0) {
        throw new Error('CORS_ALLOWED_ORIGINS est obligatoire en production.');
    }

    const allowedOrigins = new Set(configuredOrigins.length > 0
        ? configuredOrigins
        : ['http://localhost:3000', 'http://127.0.0.1:3000']);

    app.use(cors({
        origin(origin, callback) {
            if (!origin || allowedOrigins.has(origin)) return callback(null, true);
            callback(new Error('Origine non autorisée.'));
        },
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
        credentials: false,
        maxAge: 600
    }));
}

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: 'Trop de tentatives de connexion. Réessayez dans quelques minutes.' }
});

const publicWriteLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: 'Trop de demandes ont été envoyées. Réessayez dans quelques minutes.' }
});

function normalizeEmail(value) {
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isValidEmail(value) {
    return typeof value === 'string'
        && value.length <= 254
        && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function isValidPassword(value) {
    return typeof value === 'string'
        && value.length >= 12
        && value.length <= 128
        && /[a-z]/.test(value)
        && /[A-Z]/.test(value)
        && /\d/.test(value)
        && /[^A-Za-z0-9\s]/.test(value);
}

function isSafeText(value, maxLength) {
    return typeof value === 'string'
        && value.trim().length > 0
        && value.trim().length <= maxLength
        && !/[\u0000-\u001F\u007F<>]/.test(value);
}

module.exports = {
    configureSecurity,
    loginLimiter,
    publicWriteLimiter,
    normalizeEmail,
    isValidEmail,
    isValidPassword,
    isSafeText
};
