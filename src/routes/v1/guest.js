const express = require('express');
const validateObjectId = require('../../middlewares/validateObjectId');
const {
    getAllGuests,
    createNewGuest,
    getGuestById,
    updateGuest,
    deleteGuest,
} = require('../../controllers/guestController');
const validateRequest = require('../../middlewares/validateRequest');
const { verifyTokenAndAdmin } = require('../../middlewares/verifyToken');
const {
    createGuestSchema,
    updateGuestSchema,
    guestQuerySchema,
} = require('../../validators/guest.validator');
const router = express.Router();

// api/v1/guests
// prettier-ignore
router
    .route('/')
    .get(
        verifyTokenAndAdmin,
        validateRequest(guestQuerySchema, 'query'),
        getAllGuests,
    )
    .post(
        verifyTokenAndAdmin,
        validateRequest(createGuestSchema),
        createNewGuest,
    );

// api/v1/guests/:id
router
    .route('/:id')
    .get(verifyTokenAndAdmin, validateObjectId, getGuestById)
    .patch(
        verifyTokenAndAdmin,
        validateObjectId,
        validateRequest(updateGuestSchema),
        updateGuest,
    )
    .delete(verifyTokenAndAdmin, validateObjectId, deleteGuest);

module.exports = router;
