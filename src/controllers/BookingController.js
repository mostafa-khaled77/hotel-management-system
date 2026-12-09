const asyncHandler = require('express-async-handler');
const { StatusCodes } = require('http-status-codes');
const {
    createOnlineBookingService,
    createReceptionBookingService,
    getUserBookingsServices,
    getAllBookingsServices,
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

/**
 * @desc  Get User Bookings
 * @route /api/v1/bookings/my-bookings
 * @method GET
 * @access private(only Users)
 */
const getUserBookings = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const query = req.query;
    const { bookingList, pagination } = await getUserBookingsServices(
        userId,
        query,
    );
    res.success(bookingList, StatusCodes.OK, pagination);
});

/**
 * @desc  Get All Bookings
 * @route /api/v1/bookings/
 * @method GET
 * @access private(only Admins)
 */
const getAllBookings = asyncHandler(async (req, res) => {
    const query = req.query;
    const { bookingList, pagination } = await getAllBookingsServices(query);
    res.success(bookingList, StatusCodes.OK, pagination);
});

module.exports = {
    createOnlineBooking,
    createReceptionBooking,
    getUserBookings,
    getAllBookings,
};
