const express = require('express');
const router = express.Router();
const {
    verifyToken,
    verifyTokenAndAdmin,
} = require('../middlewares/verifyToken');
const {
    createOnlineBooking,
    createReceptionBooking,
    getUserBookings,
    getAllBookings,
    updateBookingStatus,
    cancelBooking,
} = require('../controllers/bookingController');
const validateObjectId = require('../middlewares/validateObjectId');

router.post('/online', verifyToken, createOnlineBooking);
router.post('/reception', verifyTokenAndAdmin, createReceptionBooking);
router.get('/my-bookings', verifyToken, getUserBookings);
router.get('/', verifyTokenAndAdmin, getAllBookings);
router.patch(
    '/:id/status',
    verifyTokenAndAdmin,
    validateObjectId,
    updateBookingStatus,
);
router.patch('/:id/cancel', verifyToken, validateObjectId, cancelBooking);

module.exports = router;
