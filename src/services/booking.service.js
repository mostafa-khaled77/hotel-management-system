const { StatusCodes } = require('http-status-codes');
const {
    validateOnlineBooking,
    Booking,
    validateReceptionBooking,
    validateGetAllBookingsQueries,
    validateBookingStatusUpdate,
} = require('../models/booking.model');
const AppError = require('../utils/AppError');
const validationError = require('../utils/validationError');
const { Room } = require('../models/room.model');
const ERROR_CODES = require('../constants/errorCodes');
const { STATUS, SOURCE } = require('../constants/status');
const {
    ensureGuestForBookingService,
    resolveReceptionGuest,
} = require('./guest.service');
const mongoose = require('mongoose');
const todayInHotel = require('../utils/date.utils');
const { Guest } = require('../models/guest.model');
const getPagination = require('../utils/pagination');
const {
    BOOKINGS_GUEST_SORT,
    BOOKING_SORT,
} = require('../constants/bookingSort');
const bookingFilter = require('../utils/bookingFilter');
const getSort = require('../utils/sort');
const { ROLES } = require('../constants/roles');
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const createBookingCore = async ({ value, source, resolveGuest }) => {
    const today = todayInHotel();
    const checkInDateString = value.checkInDate.toISOString().slice(0, 10);
    if (checkInDateString < today) {
        throw new AppError(
            StatusCodes.BAD_REQUEST,
            ERROR_CODES.BAD_REQUEST,
            'Check in date can not be in the past',
        );
    }
    const totalNights = (value.checkOutDate - value.checkInDate) / MS_PER_DAY;

    const session = await mongoose.startSession();
    let newBooking;
    try {
        await session.withTransaction(async () => {
            const room = await Room.findById(value.room)
                .select('+bookingVersion')
                .session(session);
            if (!room) {
                throw new AppError(
                    StatusCodes.NOT_FOUND,
                    ERROR_CODES.NOT_FOUND,
                    'Room Not Found',
                );
            }
            if (!room.isAvailable) {
                throw new AppError(
                    StatusCodes.CONFLICT,
                    ERROR_CODES.CONFLICT,
                    'Room is not available',
                );
            }
            if (room.capacity < value.guestsCount) {
                throw new AppError(
                    StatusCodes.BAD_REQUEST,
                    ERROR_CODES.BAD_REQUEST,
                    'Guests count exceeds room capacity',
                );
            }
            const pricePerNight = room.price; // Pricing SnapShot
            const totalPrice = totalNights * pricePerNight;
            const versionCondition =
                room.bookingVersion === 0
                    ? { $in: [0, null] }
                    : room.bookingVersion;
            const updatedRoom = await Room.findOneAndUpdate(
                {
                    _id: room._id,
                    bookingVersion: versionCondition,
                    isAvailable: true,
                },
                {
                    $inc: { bookingVersion: 1 },
                },
                {
                    returnDocument: 'after',
                    session,
                },
            );
            if (!updatedRoom) {
                throw new AppError(
                    StatusCodes.CONFLICT,
                    ERROR_CODES.CONFLICT,
                    'Room availability has changed. Please try again.',
                );
            }

            const conflictingBooking = await Booking.findOne({
                room: value.room,
                status: { $ne: STATUS.CANCELLED }, // Confirmed - checkIn - checkOut
                checkInDate: { $lt: value.checkOutDate }, // Check-in before check-out
                checkOutDate: { $gt: value.checkInDate }, // Check-out after check-in
            }).session(session);
            if (conflictingBooking) {
                throw new AppError(
                    StatusCodes.CONFLICT,
                    ERROR_CODES.CONFLICT,
                    'This room is already booked for the selected dates.',
                );
            }
            const guest = await resolveGuest(session);
            [newBooking] = await Booking.create(
                [
                    {
                        guest,
                        room: room._id,
                        checkInDate: value.checkInDate,
                        checkOutDate: value.checkOutDate,
                        guestsCount: value.guestsCount,
                        pricePerNight,
                        totalPrice,
                        source,
                        notes: value.notes,
                    },
                ],
                { session },
            );
        });
    } finally {
        await session.endSession();
    }
    return newBooking;
};

const createOnlineBookingService = async (userId, bookingData) => {
    const { error, value } = validateOnlineBooking(bookingData);
    if (error) {
        throw validationError(error);
    }
    return createBookingCore({
        value,
        source: SOURCE.ONLINE,
        resolveGuest: (session) =>
            ensureGuestForBookingService(userId, session),
    });
};

const createReceptionBookingService = async (bookingData) => {
    const { error, value } = validateReceptionBooking(bookingData);
    if (error) {
        throw validationError(error);
    }
    const { guest: guestInputs, ...data } = value;
    return createBookingCore({
        value: data,
        source: SOURCE.RECEPTION,
        resolveGuest: (session) => resolveReceptionGuest(guestInputs, session),
    });
};

const getUserBookingsService = async (userId, query) => {
    const guest = await Guest.findOne({ user: userId });

    const { page, limit, skip } = getPagination(query);

    let bookingList = [];
    let total = 0;

    if (guest) {
        const filter = {
            guest: guest._id,
        };

        [bookingList, total] = await Promise.all([
            Booking.find(filter)
                .sort(BOOKINGS_GUEST_SORT.DEFAULT)
                .skip(skip)
                .limit(limit)
                .populate('room'),
            Booking.countDocuments(filter),
        ]);
    }

    return {
        bookingList,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

const getAllBookingsService = async (query) => {
    const { error, value } = validateGetAllBookingsQueries(query);
    if (error) {
        throw validationError(error);
    }
    const { page, limit, skip } = getPagination(value);
    const filter = bookingFilter(value);
    const sortBy = getSort(
        value.sort,
        BOOKING_SORT.ALLOWED_FIELDS,
        BOOKING_SORT.DEFAULT,
    );

    const [bookingList, total] = await Promise.all([
        Booking.find(filter)
            .sort(sortBy)
            .skip(skip)
            .limit(limit)
            .populate('guest', 'firstName lastName email phone')
            .populate('room', 'roomNumber price isAvailable'),
        Booking.countDocuments(filter),
    ]);
    return {
        bookingList,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
};

const updateBookingStatusService = async (bookingId, bookingData) => {
    const { error, value } = validateBookingStatusUpdate(bookingData);
    if (error) {
        throw validationError(error);
    }
    const booking = await Booking.findById(bookingId);
    if (!booking) {
        throw new AppError(
            StatusCodes.NOT_FOUND,
            ERROR_CODES.NOT_FOUND,
            'Booking Not Found',
        );
    }
    const isValidTransition =
        (booking.status === STATUS.CONFIRMED &&
            value.status === STATUS.CHECKED_IN) ||
        (booking.status === STATUS.CHECKED_IN &&
            value.status === STATUS.CHECKED_OUT);

    if (!isValidTransition) {
        throw new AppError(
            StatusCodes.CONFLICT,
            ERROR_CODES.CONFLICT,
            `cannot change booking status from ${booking.status} to ${value.status}`,
        );
    }
    const updateBooking = await Booking.findOneAndUpdate(
        {
            _id: bookingId,
            status: booking.status,
        },
        { $set: { status: value.status } },
        { returnDocument: 'after', runValidators: true },
    );
    if (!updateBooking) {
        throw new AppError(
            StatusCodes.CONFLICT,
            ERROR_CODES.CONFLICT,
            'Booking status has changed , please try again',
        );
    }

    return updateBooking;
};

const cancelBookingService = async (bookingId, user) => {
    const booking = await Booking.findById(bookingId).populate('guest');
    if (!booking) {
        throw new AppError(
            StatusCodes.NOT_FOUND,
            ERROR_CODES.NOT_FOUND,
            'Booking is not found',
        );
    }

    const isAdmin = user.role === ROLES.ADMIN;
    const isOwner = booking.guest.user?.toString() === user.id;
    if (!isAdmin && !isOwner) {
        throw new AppError(
            StatusCodes.FORBIDDEN,
            ERROR_CODES.FORBIDDEN,
            "You're not allowed",
        );
    }

    const isValidTransition =
        booking.status === STATUS.CONFIRMED ||
        booking.status === STATUS.CHECKED_IN;

    if (!isValidTransition) {
        throw new AppError(
            StatusCodes.CONFLICT,
            ERROR_CODES.INVALID_BOOKING_STATUS,
            'This booking cannot be cancelled',
        );
    }

    const cancelledBooking = await Booking.findOneAndUpdate(
        { _id: bookingId, status: booking.status },
        { $set: { status: STATUS.CANCELLED } },
        { returnDocument: 'after', runValidators: true },
    );
    if (!cancelledBooking) {
        (StatusCodes.CONFLICT,
            ERROR_CODES.CONFLICT,
            'Booking status has changed. Please try again.');
    }
    return cancelledBooking;
};
module.exports = {
    createOnlineBookingService,
    createReceptionBookingService,
    getUserBookingsService,
    getAllBookingsService,
    updateBookingStatusService,
    cancelBookingService,
};
