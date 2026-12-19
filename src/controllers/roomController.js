const asyncHandler = require('express-async-handler');
const { StatusCodes } = require('http-status-codes');
const {
    createRoomService,
    findRoomByIdService,
    getAllRoomsService,
    updateRoomService,
    deleteRoomService,
} = require('../services/room.service');

/**
 * @desc  Get All Rooms
 * @route /api/v1/rooms
 * @method GET
 * @access public
 */
const getAllRooms = asyncHandler(async (req, res) => {
    const { roomList, pagination } = await getAllRoomsService(req.query);
    res.success(roomList, StatusCodes.OK, pagination);
});

/**
 * @desc  Get Room By Id
 * @route /api/v1/rooms/:id
 * @method GET
 * @access public
 */
const getRoomById = asyncHandler(async (req, res) => {
    const room = await findRoomByIdService(req.params.id);
    res.success(room);
});

/**
 * @desc  Create New Room
 * @route /api/v1/rooms
 * @method POST
 * @access private(only Admins)
 */
const createNewRoom = asyncHandler(async (req, res) => {
    const result = await createRoomService(res.locals.validatedData);
    res.success(result, StatusCodes.CREATED);
});

/**
 * @desc  Update Room
 * @route /api/v1/rooms/:id
 * @method PATCH
 * @access private(only Admins)
 */
const updateRoom = asyncHandler(async (req, res) => {
    const updatedRoom = await updateRoomService(
        req.params.id,
        res.locals.validatedData,
    );
    res.success(updatedRoom);
});

/**
 * @desc  Delete Room
 * @route /api/v1/rooms/:id
 * @method DELETE
 * @access private(only Admins)
 */
const deleteRoom = asyncHandler(async (req, res) => {
    await deleteRoomService(req.params.id);
    res.status(StatusCodes.NO_CONTENT).send();
});

module.exports = {
    getAllRooms,
    getRoomById,
    createNewRoom,
    updateRoom,
    deleteRoom,
};
