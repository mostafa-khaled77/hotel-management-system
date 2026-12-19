require('dotenv').config();
require('./config/validateEnv')();
const app = require('./app');
const connectionToDB = require('./config/db');
const PORT = process.env.PORT || 5000;

const startServer = async () => {
    try {
        await connectionToDB();
        app.listen(PORT, () => {
            console.log(`Server is running on port ${PORT}`);
        });
    } catch (error) {
        console.log('Failed to connect to Database', error);
        process.exitCode = 1;
    }
};
startServer();
