const connectionToDB = require('./src/config/db');
const { rooms, defaultAdmin, guests } = require('./data');
const { Room } = require('./src/models/room.model');
const { User } = require('./src/models/user.model');
const generateToken = require("./src/utils/jwt");
const { Guest } = require('./src/models/guest.model');
require('dotenv').config();
connectionToDB();


// Import Admin
const importAdmin = async () => {
  try {
    let admin = await User.findOne({ email: defaultAdmin.email });
    if(!admin){
        admin = await User.create(defaultAdmin);
        console.log('Default Admin Imported Successfully');
    }else{
        console.log('Admin is already existing !');
    }
     const token = generateToken(admin);
     console.log('Admin Token:', token);
    process.exit(0)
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
        await Room.insertMany(rooms)
        console.log("Rooms Imported");
        process.exit(0)
    } catch (error) {
        console.log(error);
        process.exit(1)
    }
}
//  Delete Rooms
const deleteRooms = async () => {
    try {
        await Room.deleteMany()
        console.log("Rooms Deleted");
        process.exit(0)
    } catch (error) {
        console.log(error);
        process.exit(1)
    }
}


if (process.argv[2] === '-import-admin') {
    importAdmin();
} else if (process.argv[2] === '-import-rooms') {
    importRooms();
} else if (process.argv[2] === '-delete-rooms') {
    deleteRooms();
} else if (process.argv[2] === '-import-guests') {
    importGuests();
}