const { rateLimit } = require('express-rate-limit');
const { StatusCodes } = require('http-status-codes');
const ERROR_CODES = require('../constants/errorCodes');

const rateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        res.status(StatusCodes.TOO_MANY_REQUESTS).json({
            error: {
                code: ERROR_CODES.TOO_MANY_REQUESTS,
                message: 'Too many requests. Please try again later.',
                details: null,
            },
        });
    },
});

module.exports = rateLimiter;
