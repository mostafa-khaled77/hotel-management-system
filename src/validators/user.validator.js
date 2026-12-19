const Joi = require('joi');
const { ROLES } = require('../constants/roles');

const updateUserSchema = Joi.object({
    firstName: Joi.string().trim().min(1),
    lastName: Joi.string().trim().min(1),
    profileImage: Joi.string().trim().uri().allow(''),
    phone: Joi.string()
        .trim()
        .pattern(/^01[0125][0-9]{8}$/)
        .message('Please Enter Valid Egyptian Number')
        .allow(''),
})
    .min(1)
    .unknown(false);

// Validate User Role
const updateUserRoleSchema = Joi.object({
    role: Joi.string()
        .valid(...Object.values(ROLES))
        .required(),
});

module.exports = {
    updateUserSchema,
    updateUserRoleSchema,
};
