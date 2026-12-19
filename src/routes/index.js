const express = require('express');
const router = express.Router();
const rateLimiter = require('../middlewares/rateLimiter');
const healthRoutes = require('./health.routes');
const v1Routes = require('./v1');

router.use('/api/v1', rateLimiter);
router.use(healthRoutes);
router.use('/api/v1', v1Routes);

module.exports = router;
