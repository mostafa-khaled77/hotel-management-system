const express = require('express');
const {
    getAllRooms,
    createNewRoom,
    getRoomById,
    updateRoom,
    deleteRoom,
} = require('../../controllers/roomController');
const validateRequest = require('../../middlewares/validateRequest');
const { verifyTokenAndAdmin } = require('../../middlewares/verifyToken');
const validateObjectId = require('../../middlewares/validateObjectId');
const {
    createRoomSchema,
    updateRoomSchema,
} = require('../../validators/room.validator');
const router = express.Router();

// api/v1/rooms
// prettier-ignore
router.route('/').get(getAllRooms)
                .post(verifyTokenAndAdmin, validateRequest(createRoomSchema), createNewRoom);

// api/v1/rooms/:id
router
    .route('/:id')
    .get(validateObjectId, getRoomById)
    .patch(
        verifyTokenAndAdmin,
        validateObjectId,
        validateRequest(updateRoomSchema),
        updateRoom,
    )
    .delete(verifyTokenAndAdmin, validateObjectId, deleteRoom);

module.exports = router;
