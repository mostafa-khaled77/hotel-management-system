const express = require('express');
const router = express.Router();
const {
    verifyToken,
    verifyTokenAndAdmin,
} = require('../middlewares/verifyToken');
const {
    createOnlineBooking,
    createReceptionBooking,
} = require('../controllers/BookingController');

router.post('/online', verifyToken, createOnlineBooking);
router.post('/reception', verifyTokenAndAdmin, createReceptionBooking);

module.exports = router;
