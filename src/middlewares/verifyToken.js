const asyncHandler = require('express-async-handler');
const AppError = require('../utils/AppError');
const { StatusCodes } = require('http-status-codes');
const ERROR_CODES = require('../constants/errorCodes');
const jwt = require('jsonwebtoken');
const { ROLES } = require('../constants/roles');

const extractToken = (req) => {
    const authorization = req.headers.authorization;
    if (authorization) {
        const parts = authorization.trim().split(/\s+/);
        if (
            parts.length === 2 &&
            parts[0].toLowerCase() === 'bearer' &&
            parts[1]
        ) {
            return parts[1];
        }
    }
    return req.cookies?.token;
};

const authenticateUser = (req) => {
    const token = extractToken(req);
    if (!token) {
        throw new AppError(
            StatusCodes.UNAUTHORIZED,
            ERROR_CODES.UNAUTHORIZED,
            'No token provided!',
        );
    }
    try {
        return jwt.verify(token, process.env.JWT_SECRET);
    } catch {
        throw new AppError(
            StatusCodes.UNAUTHORIZED,
            ERROR_CODES.UNAUTHORIZED,
            'Invalid or expired token!',
        );
    }
};

const verifyToken = asyncHandler(async (req, res, next) => {
    req.user = authenticateUser(req);
    next();
});

const verifyTokenAndAuthorization = asyncHandler(async (req, res, next) => {
    req.user = authenticateUser(req);
    if (!req.params.id) {
        return next(
            new AppError(
                StatusCodes.BAD_REQUEST,
                ERROR_CODES.BAD_REQUEST,
                'Route parameter is missing.',
            ),
        );
    }
    const isOwner = req.user.id === req.params.id;
    const isAdmin = req.user.role === ROLES.ADMIN;
    if (!isAdmin && !isOwner) {
        return next(
            new AppError(
                StatusCodes.FORBIDDEN,
                ERROR_CODES.FORBIDDEN,
                "You're not allowed.",
            ),
        );
    }
    next();
});

const verifyTokenAndAdmin = asyncHandler(async (req, res, next) => {
    req.user = authenticateUser(req);
    if (req.user.role === ROLES.ADMIN) {
        return next();
    } else {
        return next(
            new AppError(
                StatusCodes.FORBIDDEN,
                ERROR_CODES.FORBIDDEN,
                "You're not allowed only admins",
            ),
        );
    }
});

module.exports = {
    verifyToken,
    verifyTokenAndAuthorization,
    verifyTokenAndAdmin,
};
