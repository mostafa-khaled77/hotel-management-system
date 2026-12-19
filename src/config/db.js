const mongoose = require('mongoose');

async function connectionToDB() {
    try {
        const uri = process.env.MONGO_URI;
        if (!uri) {
            throw new Error('MONGO_URI is not defined');
        }
        await mongoose.connect(uri);
        console.log('Connect To DataBase ..');
    } catch (error) {
        console.log('Failed To Connect DataBase', error);
        throw error;
    }
}

module.exports = connectionToDB;
