const allowedOrigins = [process.env.FRONTEND_URL];

const corsOptions = {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    credentials: true,
};

module.exports = corsOptions;
