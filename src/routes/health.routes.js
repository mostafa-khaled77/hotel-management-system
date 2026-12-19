const express = require("express");
const { StatusCodes } = require("http-status-codes");

const router = express.Router();

router.get('/health', (_req, res) => {
    res.success(
        {
            status: 'ok',
            timestamp: new Date().toISOString(),
            message: 'Hotel Management API is running',
        },
        StatusCodes.OK,
    );
});

module.exports = router;
