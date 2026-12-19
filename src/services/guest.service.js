const { StatusCodes } = require('http-status-codes');
const { GUEST_SORT } = require('../constants/guestSort');
const { Guest } = require('../models/guest.model');
const { createGuestSchema } = require('../validators/guest.validator');
const AppError = require('../utils/AppError');
const guestFilter = require('../utils/guestFilter');
const getPagination = require('../utils/pagination');
const getSort = require('../utils/sort');
const ERROR_CODES = require('../constants/errorCodes');
const { User } = require('../models/user.model');
const { default: mongoose } = require('mongoose');
const validationError = require('../utils/validationError');

const ensureGuestForBookingService = async (userId, session) => {
    const user = await User.findById(userId)
        .select('firstName lastName email phone')
        .session(session);
    if (!user) {
        throw new AppError(
            StatusCodes.NOT_FOUND,
            ERROR_CODES.NOT_FOUND,
            'User Not Found',
        );
    }
    const firstName = user.firstName?.trim();
    const lastName = user.lastName?.trim();
    if (!firstName || !lastName) {
        throw new AppError(
            StatusCodes.BAD_REQUEST,
            ERROR_CODES.BAD_REQUEST,
            'Please complete your account profile with a valid first and last name before booking.',
        );
    }

    const guest = await Guest.findOne({ user: userId }).session(session);
    if (guest) {
        return guest._id;
    }

    const [newGuest] = await Guest.create(
        [
            {
                user: userId,
                firstName,
                lastName,
                email: user.email,
                phone: user.phone?.trim() || '',
            },
        ],
        { session },
    );
    return newGuest._id;
};
const resolveReceptionGuest = async (guestInput, session) => {
    if (typeof guestInput === 'string') {
        if (!mongoose.isValidObjectId(guestInput)) {
            throw new AppError(
                StatusCodes.BAD_REQUEST,
                ERROR_CODES.BAD_REQUEST,
                'Invalid guest id',
            );
        }
        const guest = await Guest.findById(guestInput)
            .select('_id')
            .session(session);
        if (!guest) {
            throw new AppError(
                StatusCodes.NOT_FOUND,
                ERROR_CODES.NOT_FOUND,
                'Guest Not Found',
            );
        }
        return guest._id;
    } else if (
        typeof guestInput === 'object' &&
        guestInput !== null &&
        !Array.isArray(guestInput)
    ) {
        const { error, value } = createGuestSchema.validate(guestInput, {
            abortEarly: false,
        });
        if (error) {
            throw validationError(error);
        }
        const [newGuest] = await Guest.create(
            [
                {
                    firstName: value.firstName,
                    lastName: value.lastName,
                    email: value.email,
                    phone: value.phone,
                },
            ],
            { session },
        );
        return newGuest._id;
    }
    throw new AppError(
        StatusCodes.BAD_REQUEST,
        ERROR_CODES.BAD_REQUEST,
        'Invalid guest input',
    );
};

const getAllGuestsService = async (query) => {
    const { page, limit, skip } = getPagination(query);
    const filter = guestFilter(query);
    const sortBy = getSort(
        query.sort,
        GUEST_SORT.ALLOWED_FIELDS,
        GUEST_SORT.DEFAULT,
    );
    const [guestsList, total] = await Promise.all([
        Guest.find(filter).sort(sortBy).skip(skip).limit(limit),
        Guest.countDocuments(filter),
    ]);
    return {
        guestsList,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

const getGuestByIdService = async (guestId) => {
    const guest = await Guest.findById(guestId);
    if (!guest) {
        throw new AppError(
            StatusCodes.NOT_FOUND,
            ERROR_CODES.NOT_FOUND,
            'Guest not found !',
        );
    }
    return guest;
};

const createNewGuestService = async (guestData) => {
    const guest = new Guest({
        firstName: guestData.firstName,
        lastName: guestData.lastName,
        email: guestData.email,
        phone: guestData.phone,
    });
    return await guest.save();
};

const updateGuestService = async (guestId, guestData) => {
    const updatedGuest = await Guest.findByIdAndUpdate(
        guestId,
        { $set: guestData },
        { returnDocument: 'after', runValidators: true },
    );
    if (!updatedGuest) {
        throw new AppError(
            StatusCodes.NOT_FOUND,
            ERROR_CODES.NOT_FOUND,
            'Guest not found',
        );
    }
    return updatedGuest;
};

const deleteGuestService = async (guestId) => {
    const deletedGuest = await Guest.findByIdAndDelete(guestId);
    if (!deletedGuest) {
        throw new AppError(
            StatusCodes.NOT_FOUND,
            ERROR_CODES.NOT_FOUND,
            'Guest Not Found',
        );
    }
    return deletedGuest;
};

module.exports = {
    getAllGuestsService,
    getGuestByIdService,
    createNewGuestService,
    updateGuestService,
    deleteGuestService,
    ensureGuestForBookingService,
    resolveReceptionGuest,
};
