const express = require('express');
const { successResponse } = require('./middlewares/successResponse');
const { errorHandler, notFound } = require('./middlewares/errorHandler');
const cookieParser = require('cookie-parser');
require('./config/passport');
const cors = require('cors');
const corsOptions = require('./config/cors');
const { default: helmet } = require('helmet');
const morgan = require('morgan');
const routes = require('./routes');

// Init App
const app = express();

// Apply MiddleWares
app.use(helmet());
app.use(cors(corsOptions));
app.use(morgan('dev'));
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use(successResponse);

// Routes
app.use(routes);

// Error Handlers
app.use(notFound);
app.use(errorHandler);

module.exports = app;
