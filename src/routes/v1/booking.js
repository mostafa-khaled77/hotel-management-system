const express = require('express');
const router = express.Router();
const validateRequest = require('../../middlewares/validateRequest');
const {
    onlineBookingSchema,
    receptionBookingSchema,
    bookingStatusUpdateSchema,
    getAllBookingsQueriesSchema,
} = require('../../validators/booking.validator');
const {
    verifyToken,
    verifyTokenAndAdmin,
} = require('../../middlewares/verifyToken');
const {
    createOnlineBooking,
    createReceptionBooking,
    getUserBookings,
    getAllBookings,
    updateBookingStatus,
    cancelBooking,
} = require('../../controllers/bookingController');
const validateObjectId = require('../../middlewares/validateObjectId');

router.post(
    '/online',
    verifyToken,
    validateRequest(onlineBookingSchema),
    createOnlineBooking,
);
router.post(
    '/reception',
    verifyTokenAndAdmin,
    validateRequest(receptionBookingSchema),
    createReceptionBooking,
);
router.get('/my-bookings', verifyToken, getUserBookings);
router.get(
    '/',
    verifyTokenAndAdmin,
    validateRequest(getAllBookingsQueriesSchema, 'query'),
    getAllBookings,
);
router.patch(
    '/:id/status',
    verifyTokenAndAdmin,
    validateObjectId,
    validateRequest(bookingStatusUpdateSchema),
    updateBookingStatus,
);
router.patch('/:id/cancel', verifyToken, validateObjectId, cancelBooking);

module.exports = router;
