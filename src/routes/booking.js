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
} = require('../controllers/BookingController');

router.post('/online', verifyToken, createOnlineBooking);
router.post('/reception', verifyTokenAndAdmin, createReceptionBooking);
router.get('/my-bookings', verifyToken, getUserBookings);
router.get('/', verifyTokenAndAdmin, getAllBookings);

module.exports = router;
