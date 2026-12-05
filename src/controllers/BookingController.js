const asyncHandler = require('express-async-handler');
const { StatusCodes } = require('http-status-codes');
const {
    createOnlineBookingService,
    createReceptionBookingService,
} = require('../services/booking.service');

/**
 * @desc  Create New online Booking
 * @route /api/v1/bookings/online
 * @method POST
 * @access private(only users)
 */
const createOnlineBooking = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const bookingData = req.body;
    const newBooking = await createOnlineBookingService(userId, bookingData);
    res.success(newBooking, StatusCodes.CREATED);
});

/**
 * @desc  Create New Walk-In Booking
 * @route /api/v1/bookings/reception
 * @method POST
 * @access private(only Admin)
 */
const createReceptionBooking = asyncHandler(async (req, res) => {
    const booking = await createReceptionBookingService(req.body);
    res.success(booking, StatusCodes.CREATED);
});

module.exports = {
    createOnlineBooking,
    createReceptionBooking,
};
