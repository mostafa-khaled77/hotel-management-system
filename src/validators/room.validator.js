const Joi = require('joi');

// Validate Create Room
const createRoomSchema = Joi.object({
    roomType: Joi.string().valid('Single', 'Double').required(),
    roomNumber: Joi.number().integer().min(1).required(),
    price: Joi.number().min(0).required(),
    capacity: Joi.number().integer().min(1).required(),
    floor: Joi.number().integer().optional(),
    description: Joi.string().trim().required(),
    isAvailable: Joi.boolean().optional(),
});

// Validate Update Room
const updateRoomSchema = Joi.object({
    roomType: Joi.string().valid('Single', 'Double'),
    roomNumber: Joi.number().integer().min(1),
    price: Joi.number().min(0),
    capacity: Joi.number().integer().min(1),
    floor: Joi.number().integer(),
    description: Joi.string().trim(),
    isAvailable: Joi.boolean(),
}).min(1);

module.exports = {
    createRoomSchema,
    updateRoomSchema,
};
