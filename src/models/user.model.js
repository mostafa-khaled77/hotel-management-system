const { default: mongoose } = require('mongoose');
const { toJSONPlugin } = require('../config/toJSON.plugin');
const { ROLES } = require('../constants/roles');

const UserSchema = new mongoose.Schema(
    {
        googleId: {
            type: String,
            required: true,
            unique: true,
        },
        firstName: {
            type: String,
            trim: true,
        },
        lastName: {
            type: String,
            trim: true,
        },
        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
            unique: true,
        },
        profileImage: {
            type: String,
            default: '',
            trim: true,
        },
        phone: {
            type: String,
            default: '',
            trim: true,
        },
        role: {
            type: String,
            enum: Object.values(ROLES),
            default: ROLES.USER,
        },
    },
    { timestamps: true },
);

UserSchema.plugin(toJSONPlugin);
const User = mongoose.model('User', UserSchema);

module.exports = {
    User,
};
