const { StatusCodes } = require('http-status-codes');
const AppError = require('../utils/AppError');
const ERROR_CODES = require('../constants/errorCodes');

const notFound = (req, res, next) => {
    next(
        new AppError(
            StatusCodes.NOT_FOUND,
            ERROR_CODES.NOT_FOUND,
            `Can't find this ${req.originalUrl}`,
        ),
    );
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
    if (err instanceof AppError) {
        return res.status(err.statusCode).json({
            error: {
                code: err.code,
                message: err.message,
                details: err.details,
            },
        });
    }

    if (err.code === 11000) {
        const field = Object.keys(err.keyValue || {})[0] || 'field';
        return res.status(StatusCodes.CONFLICT).json({
            error: {
                code: ERROR_CODES.DUPLICATE_KEY,
                message: `${field} already exists.`,
                details: [],
            },
        });
    }

    console.error('Unhandled Error:', err);
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
        error: {
            code: ERROR_CODES.INTERNAL_SERVER_ERROR,
            message: 'Something went wrong.',
            details: [],
        },
    });
};

module.exports = {
    notFound,
    errorHandler,
};
