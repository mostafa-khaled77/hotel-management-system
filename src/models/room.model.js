const mongoose = require('mongoose');
const { toJSONPlugin } = require('../config/toJSON.plugin');

const RoomSchema = new mongoose.Schema(
    {
        roomType: {
            type: String,
            required: true,
            enum: ['Single', 'Double'],
        },
        roomNumber: {
            type: Number,
            required: true,
            min: 1,
            unique: true,
        },
        price: {
            type: Number,
            min: 0,
            required: true,
        },
        capacity: {
            type: Number,
            min: 1,
            required: true,
        },
        floor: {
            type: Number,
        },
        description: {
            type: String,
            trim: true,
        },
        isAvailable: {
            type: Boolean,
            default: true,
        },
        bookingVersion: {
            type: Number,
            default: 0,
            select: false,
        },
    },
    { timestamps: true },
);
RoomSchema.plugin(toJSONPlugin);

const Room = mongoose.model('Room', RoomSchema);

module.exports = {
    Room,
};
