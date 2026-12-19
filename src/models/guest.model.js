const { default: mongoose } = require('mongoose');
const { toJSONPlugin } = require('../config/toJSON.plugin');

const GuestSchema = mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },
        firstName: {
            type: String,
            required: true,
            trim: true,
        },
        lastName: {
            type: String,
            required: true,
            trim: true,
        },
        email: {
            type: String,
            trim: true,
            lowercase: true,
            unique: true,
            sparse: true,
        },
        phone: {
            type: String,
            trim: true,
        },
    },
    { timestamps: true },
);

GuestSchema.index(
    { user: 1 },
    {
        unique: true,
        partialFilterExpression: {
            user: { $type: 'objectId' },
        },
    },
);

GuestSchema.plugin(toJSONPlugin);

const Guest = mongoose.model('Guest', GuestSchema);

module.exports = {
    Guest,
};
