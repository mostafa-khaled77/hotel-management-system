const express = require('express');
const {
    getSelfUser,
    updateUserProfile,
    getAllUsers,
    deleteAnUser,
    getUserById,
    updateUserRole,
} = require('../../controllers/userController');
const validateRequest = require('../../middlewares/validateRequest');
const {
    updateUserSchema,
    updateUserRoleSchema,
} = require('../../validators/user.validator');
const {
    verifyToken,
    verifyTokenAndAdmin,
    verifyTokenAndAuthorization,
} = require('../../middlewares/verifyToken');
const validateObjectId = require('../../middlewares/validateObjectId');
const router = express.Router();

router.route('/me').get(verifyToken, getSelfUser);
router
    .route('/updateUser')
    .patch(verifyToken, validateRequest(updateUserSchema), updateUserProfile);
router.route('/').get(verifyTokenAndAdmin, getAllUsers);
router
    .route('/:id')
    .get(verifyTokenAndAdmin, validateObjectId, getUserById)
    .delete(verifyTokenAndAuthorization, validateObjectId, deleteAnUser);
router
    .route('/:id/role')
    .patch(
        verifyTokenAndAdmin,
        validateObjectId,
        validateRequest(updateUserRoleSchema),
        updateUserRole,
    );

module.exports = router;
