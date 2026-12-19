const asyncHandler = require('express-async-handler');
const { StatusCodes } = require('http-status-codes');
const {
    createOnlineBookingService,
    createReceptionBookingService,
    getUserBookingsService,
    getAllBookingsService,
    updateBookingStatusService,
    cancelBookingService,
} = require('../services/booking.service');

/**
 * @desc  Create New online Booking
 * @route /api/v1/bookings/online
 * @method POST
 * @access private(only users)
 */
const createOnlineBooking = asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const bookingData = res.locals.validatedData;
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
    const booking = await createReceptionBookingService(
        res.locals.validatedData,
    );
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
    const { bookingList, pagination } = await getUserBookingsService(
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
    const query = res.locals.validatedData;
    const { bookingList, pagination } = await getAllBookingsService(query);
    res.success(bookingList, StatusCodes.OK, pagination);
});

/**
 * @desc  Update Booking Status
 * @route /api/v1/bookings/:id/status
 * @method PATCH
 * @access private(only Admins)
 */
const updateBookingStatus = asyncHandler(async (req, res) => {
    const bookingId = req.params.id;
    const bookingData = res.locals.validatedData;
    const updateBooking = await updateBookingStatusService(
        bookingId,
        bookingData,
    );
    res.success(updateBooking, StatusCodes.OK);
});

/**
 * @desc  Cancel Booking
 * @route /api/v1/bookings/:id/cancel
 * @method PATCH
 * @access private(Admins and user itself)
 */
const cancelBooking = asyncHandler(async (req, res) => {
    const bookingId = req.params.id;
    const user = req.user;
    const cancelBooking = await cancelBookingService(bookingId, user);
    res.success(cancelBooking, StatusCodes.OK);
});

module.exports = {
    createOnlineBooking,
    createReceptionBooking,
    getUserBookings,
    getAllBookings,
    updateBookingStatus,
    cancelBooking,
};
