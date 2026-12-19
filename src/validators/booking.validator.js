const Joi = require('joi');
const { STATUS, SOURCE } = require('../constants/status');
const { createGuestSchema } = require('./guest.validator');

// Date parsing
const dateOnly = Joi.any()
    .custom((value, helpers) => {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return helpers.error('dateOnly.format');
        }
        const date = new Date(`${value}T00:00:00.000Z`);
        if (
            Number.isNaN(date.getTime()) ||
            date.toISOString().slice(0, 10) !== value
        ) {
            return helpers.error('dateOnly.invalid');
        }
        return date;
    })
    .messages({
        'dateOnly.format': '{{#label}} must use YYYY-MM-DD format.',
        'dateOnly.invalid': '{{#label}} must be a valid calendar date.',
    });

//  Check if checkOut Date after checkIn Date
const validateBookingDates = (value, helpers) => {
    const { checkInDate, checkOutDate } = value;
    if (!(checkInDate instanceof Date) || !(checkOutDate instanceof Date)) {
        return value;
    }
    if (checkOutDate <= checkInDate) {
        return helpers.error('dateRange.invalid');
    }
    return value;
};

// Validate Online Booking
const onlineBookingSchema = Joi.object({
    room: Joi.string().hex().length(24).required().messages({
        'string.hex': 'Room ID must be a valid ObjectId',
        'string.length': 'Room ID must be a valid ObjectId',
    }),
    checkInDate: dateOnly.required(),
    checkOutDate: dateOnly.required(),
    guestsCount: Joi.number().integer().min(1).required(),
    notes: Joi.string().trim().allow('').optional(),
})
    .custom(validateBookingDates)
    .messages({
        'dateRange.invalid': 'Check-out date must be after check-in date.',
    });

// Validate Reception Booking

const receptionBookingSchema = Joi.object({
    guest: Joi.when(Joi.string(), {
        then: Joi.string().hex().length(24).required(),
        otherwise: createGuestSchema.required(),
    }),
    room: Joi.string().hex().length(24).required(),
    checkInDate: dateOnly.required(),
    checkOutDate: dateOnly.required(),
    guestsCount: Joi.number().integer().min(1).required(),
    notes: Joi.string().trim().allow('').optional(),
})
    .custom(validateBookingDates)
    .messages({
        'dateRange.invalid': 'Check-out date must be after check-in date.',
    });

// Validate Update Status
const bookingStatusUpdateSchema = Joi.object({
    status: Joi.string()
        .valid(STATUS.CHECKED_IN, STATUS.CHECKED_OUT)
        .required(),
});

// Validate Get All Booking Filter
const getAllBookingsQueriesSchema = Joi.object({
    status: Joi.string()
        .custom((value, helpers) => {
            const statuses = value.split(',').map((status) => status.trim());
            if (
                !statuses.every((status) =>
                    Object.values(STATUS).includes(status),
                )
            ) {
                return helpers.error('any.invalid');
            }
            return value;
        })
        .optional()
        .messages({
            'any.invalid': `Status must be one of: ${Object.values(STATUS).join(', ')}.`,
        }),
    source: Joi.string()
        .custom((value, helpers) => {
            const sources = value.split(',').map((source) => source.trim());
            if (
                !sources.every((source) =>
                    Object.values(SOURCE).includes(source),
                )
            ) {
                return helpers.error('any.invalid');
            }
            return value;
        })
        .optional()
        .messages({
            'any.invalid': `Source must be one of: ${Object.values(SOURCE).join(', ')}.`,
        }),
    room: Joi.string().hex().length(24).optional(),
    guest: Joi.string().hex().length(24).optional(),
    page: Joi.number().integer().min(1).optional(),
    limit: Joi.number().integer().min(1).optional(),
    sort: Joi.string().trim().allow('').optional(),
});

module.exports = {
    onlineBookingSchema,
    receptionBookingSchema,
    bookingStatusUpdateSchema,
    getAllBookingsQueriesSchema,
};
