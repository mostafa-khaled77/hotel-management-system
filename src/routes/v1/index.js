const express = require('express');

const v1Routes = express.Router();

v1Routes.use('/auth', require('./auth'));
v1Routes.use('/bookings', require('./booking'));
v1Routes.use('/guests', require('./guest'));
v1Routes.use('/rooms', require('./room'));
v1Routes.use('/users', require('./user'));

module.exports = v1Routes;
