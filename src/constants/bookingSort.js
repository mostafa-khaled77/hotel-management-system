module.exports.BOOKINGS_GUEST_SORT = Object.freeze({
    DEFAULT: '-createdAt',
});

module.exports.BOOKING_SORT = Object.freeze({
    ALLOWED_FIELDS: ['createdAt', 'checkInDate', 'checkOutDate', 'totalPrice'],
    DEFAULT: '-createdAt',
});
