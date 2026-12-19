require('dotenv').config();
const connectionToDB = require('./src/config/db');
const { rooms, defaultAdmin, guests } = require('./data');
const { Room } = require('./src/models/room.model');
const { User } = require('./src/models/user.model');
const generateToken = require('./src/utils/jwt');
const { Guest } = require('./src/models/guest.model');

// Import Admin
const importAdmin = async () => {
    try {
        let admin = await User.findOne({ email: defaultAdmin.email });
        if (!admin) {
            admin = await User.create(defaultAdmin);
            console.log('Default Admin Imported Successfully');
        } else {
            console.log('Admin is already existing !');
        }
        const token = generateToken(admin);
        console.log('Admin Token:', token);
        process.exit(0);
    } catch (error) {
        console.log(error);
        process.exit(1);
    }
};

// Insert Guests
const importGuests = async () => {
    try {
        await Guest.insertMany(guests);
        console.log('Guests Imported');
        process.exit(0);
    } catch (error) {
        console.log(error);
        process.exit(1);
    }
};

//  Insert Rooms
const importRooms = async () => {
    try {
        await Room.insertMany(rooms);
        console.log('Rooms Imported');
        process.exit(0);
    } catch (error) {
        console.log(error);
        process.exit(1);
    }
};
//  Delete Rooms
const deleteRooms = async () => {
    try {
        await Room.deleteMany();
        console.log('Rooms Deleted');
        process.exit(0);
    } catch (error) {
        console.log(error);
        process.exit(1);
    }
};

const main = async () => {
    await connectionToDB();

    if (process.argv[2] === '-import-admin') {
        await importAdmin();
    } else if (process.argv[2] === '-import-rooms') {
        await importRooms();
    } else if (process.argv[2] === '-delete-rooms') {
        await deleteRooms();
    } else if (process.argv[2] === '-import-guests') {
        await importGuests();
    } else {
        console.log('Invalid seeder command');
        process.exit(1);
    }
};

main();
