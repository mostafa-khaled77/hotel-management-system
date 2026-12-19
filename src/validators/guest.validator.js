const Joi = require('joi');
const { GUEST_SORT } = require('../constants/guestSort');

// Create Guest Validation Schema
const createGuestSchema = Joi.object({
    firstName: Joi.string().trim().required(),
    lastName: Joi.string().trim().required(),
    email: Joi.string().email().trim().optional(),
    phone: Joi.string()
        .trim()
        .pattern(/^01[0125][0-9]{8}$/)
        .message('Please Enter Valid Egyptian Number')
        .optional()
        .allow('', null),
})
    .custom((value, helpers) => {
        if (!value.email && !value.phone) {
            return helpers.error('any.custom');
        }
        return value;
    })
    .messages({
        'any.custom': 'Either email or phone is required.',
    });

// Validate Update Guest
const updateGuestSchema = Joi.object({
    firstName: Joi.string().trim(),
    lastName: Joi.string().trim(),
    email: Joi.string().email().trim(),
    phone: Joi.string()
        .trim()
        .pattern(/^01[0125][0-9]{8}$/)
        .message('Please Enter Valid Egyptian Number')
        .allow('', null),
}).min(1);

// Validate Guest Queries
const guestQuerySchema = Joi.object({
    search: Joi.string().trim().allow(''),
    page: Joi.number().integer().min(1),
    limit: Joi.number().integer().min(1),
    sort: Joi.string()
        .trim()
        .allow('')
        .custom((value, helpers) => {
            const fields = value
                .split(',')
                .map((field) => field.trim())
                .filter(Boolean);

            const hasInvalidField = fields.some(
                (field) =>
                    !GUEST_SORT.ALLOWED_FIELDS.includes(
                        field.replace(/^-/, ''),
                    ),
            );

            return hasInvalidField ? helpers.error('any.invalid') : value;
        }),
});

module.exports = {
    createGuestSchema,
    updateGuestSchema,
    guestQuerySchema,
};
