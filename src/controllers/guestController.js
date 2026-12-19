const asyncHandler = require('express-async-handler');
const { StatusCodes } = require('http-status-codes');
const {
    getAllGuestsService,
    getGuestByIdService,
    createNewGuestService,
    updateGuestService,
    deleteGuestService,
} = require('../services/guest.service');

/**
 * @desc    Get All Guests
 * @route   api/v1/guests
 * @method  GET
 *  @access  private(only admins)
 */
const getAllGuests = asyncHandler(async (req, res) => {
    const { guestsList, pagination } = await getAllGuestsService(
        res.locals.validatedData,
    );
    res.success(guestsList, StatusCodes.OK, pagination);
});

/**
 * @desc    Find Guests By Id
 * @route   api/v1/guests/:id
 * @method  GET
 *  @access  private(only admins)
 */
const getGuestById = asyncHandler(async (req, res) => {
    const guest = await getGuestByIdService(req.params.id);
    res.success(guest);
});

/**
 * @desc    Create New Guests
 * @route   api/v1/guests
 * @method  POST
 *  @access  private(only admins)
 */
const createNewGuest = asyncHandler(async (req, res) => {
    const result = await createNewGuestService(res.locals.validatedData);
    res.success(result, StatusCodes.CREATED);
});

/**
 * @desc    Update Guests
 * @route   api/v1/guests/:id
 * @method  PATCH
 *  @access  private(only admins)
 */
const updateGuest = asyncHandler(async (req, res) => {
    const updatedGuest = await updateGuestService(
        req.params.id,
        res.locals.validatedData,
    );
    res.success(updatedGuest);
});

/**
 * @desc    Delete Guests
 * @route   api/v1/guests/:id
 * @method  Delete
 *  @access  private(only admins)
 */
const deleteGuest = asyncHandler(async (req, res) => {
    await deleteGuestService(req.params.id);
    res.status(StatusCodes.NO_CONTENT).send();
});

module.exports = {
    getAllGuests,
    createNewGuest,
    getGuestById,
    updateGuest,
    deleteGuest,
};
