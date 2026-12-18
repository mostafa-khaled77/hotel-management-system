# Hotel Management System

This project is a Node.js REST API for hotel operations. It currently covers
Google OAuth login, JWT-based authorization, room and guest administration,
user profile management, and the booking workflow.

The Booking implementation is on the `feat/booking-module` branch in this
repository and is included here as part of the complete project.

The API is organized by resource under `/api/v1`. The Booking Module uses
MongoDB transactions and room-level concurrency control so that a room cannot
be booked twice for overlapping dates.

## Features

### Authentication and users

- Sign in with Google OAuth 2.0 through Passport
- Create or find a User from the Google profile
- Issue a JWT and store it in an HTTP-only `token` cookie
- Accept the JWT from an `Authorization: Bearer <token>` header or the cookie
- Manage `admin` and `user` roles
- Update the current user's profile
- List, retrieve, delete, and change the role of users

### Rooms

- Public room listing with pagination
- Public room detail lookup
- Admin room creation
- Admin room updates and deletion
- Single and Double room types
- Room number, price, capacity, floor, description, and availability fields
- Room uniqueness enforced by the MongoDB room-number index

### Guests

- Admin-only guest search and listing
- Paginated guest results with sorting
- Guest creation, lookup, update, and deletion
- Linked or unlinked guest records
- Egyptian phone-number validation during guest creation

### Bookings

- Create an online booking for the authenticated user
- Create a reception/walk-in booking as an admin
- Resolve or create the guest associated with an online booking
- Reuse an existing guest or create a new guest for a reception booking
- Calculate the stay price from the room's current price and the number of nights
- Prevent overlapping active bookings for the same room
- Prevent guests from exceeding room capacity
- Track booking status and payment status
- View the authenticated user's booking history
- Let admins list and filter all bookings
- Move bookings through confirmed, checked-in, and checked-out states
- Let an owner or admin cancel a confirmed or checked-in booking
- Run booking creation inside a Mongoose transaction

Booking status values are `confirmed`, `checked-in`, `checked-out`, and
`cancelled`. Payment status values are `unpaid`, `paid`, and `refunded`.
Source values are `online` and `reception`.

## Technology Stack

- Node.js
- Express 5
- MongoDB
- Mongoose 9
- Passport 0.7 with `passport-google-oauth20`
- JSON Web Tokens with `jsonwebtoken`
- Joi
- `cookie-parser`
- `dotenv`
- `cors`
- `ms`
- `http-status-codes`
- ESLint and Prettier
- Nodemon

The `cors` package and CORS configuration are part of the completed Booking
Module branch. The repository does not define a required Node.js version.

## Requirements

Before setup, make sure you have:

- Node.js and npm
- A MongoDB deployment that supports Mongoose transactions for booking creation
- A Google OAuth 2.0 Web application

MongoDB transactions require a transaction-capable deployment, such as a
replica set or `mongos`. A standalone local MongoDB instance does not support
the booking transaction workflow.

## Installation

From the project root:

```bash
npm ci
```

Create an environment file:

```bash
cp .env.example .env
```

Replace the placeholder values and keep real secrets out of source control.
The checked-in `.env.example` provides a starting configuration.

## Environment Variables

The server validates these variables before starting:

| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | Yes | HTTP server port. `.env.example` uses `5000`; the server falls back to `5000` if it is omitted. |
| `MONGO_URI` | Yes | MongoDB connection string. Use a local replica set or a hosted MongoDB URI. |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth client ID. |
| `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth client secret. |
| `GOOGLE_CALLBACK_URL` | Yes | Exact OAuth callback URL registered with Google. |
| `JWT_SECRET` | Yes | Secret used to sign and verify JWT values. |
| `JWT_EXPIRES_IN` | Yes | JWT and cookie lifetime accepted by `jsonwebtoken` and `ms`. |
| `NODE_ENV` | No | Set to `production` to mark the authentication cookie as secure. |
| `FRONTEND_URL` | Used by the Booking branch CORS configuration | Allowed browser origin. The repository does not provide a required value. |

The Booking Module branch adds CORS middleware with `process.env.FRONTEND_URL`
as the allowed origin. It is not included in `.env.example` or the server
environment validator, so configure it explicitly when using that branch:

```dotenv
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/hotelSystemManagementDB
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_CALLBACK_URL=http://localhost:5000/api/v1/auth/google/callback
JWT_SECRET=your_private_jwt_secret
JWT_EXPIRES_IN=30d
NODE_ENV=development
FRONTEND_URL=<your-frontend-origin>
```

The exact JWT secret and hosted MongoDB credentials cannot be determined from
the repository. Generate your own JWT secret and obtain the MongoDB connection
string from your database provider.

For Google OAuth:

1. Create or select an OAuth 2.0 Web application in Google Cloud Console.
2. Copy its client ID and secret into `.env`.
3. Register `GOOGLE_CALLBACK_URL` as an authorized redirect URI.
4. Locally, the callback is
   `http://localhost:5000/api/v1/auth/google/callback`.

The Google redirect URL must exactly match the registered callback URL.

## Database Configuration

Mongoose connects using `MONGO_URI`. The example local database name is
`hotelSystemManagementDB`:

```text
mongodb://127.0.0.1:27017/hotelSystemManagementDB
```

The application models are:

- `User`: Google identity, profile fields, phone, profile image, and role
- `Room`: room type, number, price, capacity, floor, description, availability,
  and an internal booking concurrency version
- `Guest`: linked or unlinked guest identity and contact details
- `Booking`: guest, room, date range, guest count, price snapshot, total,
  status, payment status, source, and notes

Booking creation reads a room, increments `bookingVersion`, checks the room
and date overlap, resolves or creates a Guest, and creates the Booking in one
MongoDB transaction. Cancelled bookings do not participate in overlap checks.

The Mongoose Booking schema also declares indexes for room/date overlap checks,
guest history, and operational booking lists.

## Seed Data

The repository includes `seeder.js` and `data.js`:

```bash
node seeder.js -import-admin
node seeder.js -import-rooms
node seeder.js -delete-rooms
```

These commands:

- `-import-admin` creates `System Admin` once if `admin@hotel.com` is absent
- `-import-rooms` inserts the room records from `data.js`
- `-delete-rooms` removes all room records

The admin seed in `data.js` is development data. It contains a seed Google ID
and should not be treated as a secure production administrator credential.

## Running the Application

Set `.env` and make sure MongoDB is running:

```bash
npm start
```

The `start` script runs `nodemon src/server.js`. The server listens on `PORT`,
falling back to port `5000`.

Useful package scripts:

```bash
npm run lint
npm run format
```

There is no automated test script in `package.json`. `test-race-condition.js`
is a standalone race-condition script, not an npm test runner.

## Authentication and Authorization

Google OAuth starts at:

```text
GET /api/v1/auth/google
```

After Google redirects back to `/api/v1/auth/google/callback`, Passport finds
or creates the User and the controller signs a JWT. The callback sets a cookie
named `token` with `httpOnly`, `sameSite: lax`, and a configurable maximum age.
The cookie is marked secure when `NODE_ENV` is `production`.

Protected endpoints accept the JWT in either of these forms:

```http
Authorization: Bearer <JWT>
```

or a cookie:

```http
Cookie: token=<JWT>
```

The available roles are `admin` and `user`.

- Public: room listing and room detail
- Authenticated user: current profile, own bookings, booking cancellation
- Account owner or admin: delete a user
- Admin: guest administration, room writes, user listing and role changes,
  reception bookings, admin booking listing, and booking status updates

## API Route Groups

### Authentication

Base path: `/api/v1/auth`

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/auth/google` | Public | Start Google OAuth |
| `GET` | `/api/v1/auth/google/callback` | Public callback | Finish OAuth and issue the JWT cookie |
| `GET` | `/api/v1/auth/login-failed` | Public | Return the Google authentication failure response |

### Rooms

Base path: `/api/v1/rooms`

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/rooms?page=1&limit=20` | Public | List rooms by room number |
| `GET` | `/api/v1/rooms/:id` | Public | Get one room |
| `POST` | `/api/v1/rooms` | Admin | Create a room |
| `PATCH` | `/api/v1/rooms/:id` | Admin | Update a room |
| `DELETE` | `/api/v1/rooms/:id` | Admin | Delete a room |

Room creation requires `roomType`, `roomNumber`, `price`, `capacity`, and
`description`. `roomType` is `Single` or `Double`.

### Guests

Base path: `/api/v1/guests`

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/guests` | Admin | List/search/paginate guests |
| `GET` | `/api/v1/guests/:id` | Admin | Get a guest |
| `POST` | `/api/v1/guests` | Admin | Create a guest |
| `PATCH` | `/api/v1/guests/:id` | Admin | Update a guest |
| `DELETE` | `/api/v1/guests/:id` | Admin | Delete a guest |

Guest creation requires `firstName` and `lastName`, plus at least one of
`email` or `phone`. A phone value must match `01[0125]` followed by eight digits.
The list supports `search`, `page`, `limit`, and `sort`.

### Users

Base path: `/api/v1/users`

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/users/me` | Authenticated user | Get the current profile |
| `PATCH` | `/api/v1/users/updateUser` | Authenticated user | Update the current profile |
| `GET` | `/api/v1/users` | Admin | List users |
| `GET` | `/api/v1/users/:id` | Admin | Get a user |
| `DELETE` | `/api/v1/users/:id` | Account owner or admin | Delete a user |
| `PATCH` | `/api/v1/users/:id/role` | Admin | Set a user's role |

The role endpoint accepts `admin` or `user`.

### Bookings

Base path: `/api/v1/bookings`

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/bookings/online` | Authenticated user | Create a booking for the current User |
| `POST` | `/api/v1/bookings/reception` | Admin | Create a walk-in/reception booking |
| `GET` | `/api/v1/bookings/my-bookings?page=1&limit=20` | Authenticated user | List the current user's bookings |
| `GET` | `/api/v1/bookings` | Admin | List and filter all bookings |
| `PATCH` | `/api/v1/bookings/:id/status` | Admin | Advance booking status |
| `PATCH` | `/api/v1/bookings/:id/cancel` | Owner or admin | Cancel an eligible booking |

Online booking request body:

```json
{
  "room": "24-character-room-object-id",
  "checkInDate": "YYYY-MM-DD",
  "checkOutDate": "YYYY-MM-DD",
  "guestsCount": 1,
  "notes": "Late arrival"
}
```

The online service requires the user profile to have both a first name and last
name. It finds or creates a Guest linked to the authenticated User.

Reception booking request with a new Guest:

```json
{
  "guest": {
    "firstName": "Sam",
    "lastName": "Taylor",
    "email": "sam.taylor@example.com",
    "phone": "01012345678"
  },
  "room": "24-character-room-object-id",
  "checkInDate": "YYYY-MM-DD",
  "checkOutDate": "YYYY-MM-DD",
  "guestsCount": 1,
  "notes": "Walk-in"
}
```

The reception `guest` field can instead be an existing Guest ObjectId string.
Both booking types accept exact `YYYY-MM-DD` dates, require checkout to be later
than check-in, and require a positive integer `guestsCount`.

Booking creation:

- Rejects past check-in dates
- Rejects rooms that do not exist or are not available
- Rejects guest counts above room capacity
- Resolves the Guest in the same transaction
- Locks concurrency using `bookingVersion`
- Rejects overlapping non-cancelled bookings
- Stores the room price as `pricePerNight`
- Calculates `totalPrice` from nights multiplied by `pricePerNight`
- Starts new bookings as `confirmed` and `unpaid`
- Uses `online` or `reception` as the booking source

Admin booking filters accept:

- `status`: comma-separated `confirmed`, `checked-in`, `checked-out`, or
  `cancelled`
- `source`: comma-separated `online` or `reception`
- `room`: a 24-character Room ObjectId
- `guest`: a 24-character Guest ObjectId
- `page` and `limit`
- `sort`: `createdAt`, `checkInDate`, `checkOutDate`, or `totalPrice`, with an
  optional `-` prefix

The default booking sort is `-createdAt`. Page defaults to `1`, limit defaults
to `20`, and limit is capped at `100`.

Status updates only allow `checked-in` or `checked-out` in the request body,
with the implemented transitions:

- `confirmed` to `checked-in`
- `checked-in` to `checked-out`

Cancellation is allowed only from `confirmed` or `checked-in`. An account owner
can cancel a booking linked to their Guest profile, and an admin can cancel any
booking.

## API Documentation

Markdown documentation is in `src/docs/`:

- `src/docs/api.md`
- `src/docs/auth.md`
- `src/docs/room.md`
- `src/docs/guest.md`
- `src/docs/users.md`
- `src/docs/booking.md`

The Booking documents should be read together with the implemented route and
service code in the `feat/booking-module` branch.

## Postman Collection

The repository provides:

- `docs/api/postman/hotel-management-system.postman_collection.json`
- `docs/api/postman/hotel-management-system.postman_environment.json`

To use it:

1. Open Postman and choose **Import**.
2. Import the collection JSON file.
3. Import the environment JSON file.
4. Select `Hotel Management System - Local`.
5. Set `baseUrl` if the server does not run at `http://localhost:5000`.
6. Sign in through Google OAuth and place the JWT in the `token` environment
   variable for requests that use Bearer authentication.
7. Set `roomId`, `guestId`, `userId`, and `bookingId` from records created in
   the running database.

The collection contains these Booking requests:

- Create Online Booking
- Create Reception Booking
- List My Bookings
- List All Bookings
- Update Booking Status
- Cancel Booking

The online and reception booking requests also update `checkInDate` and
`checkOutDate` through pre-request scripts. The create requests store the
created booking ID in `bookingId` on a successful response.

Do not place real secrets or JWT values in collection files or commit them to
source control.

## Project Structure

```text
.
|-- data.js                     # Seed room and admin data
|-- seeder.js                   # Import/delete seed commands
|-- package.json
|-- package-lock.json
|-- docs/
|   `-- api/postman/            # Postman collection and local environment
|-- src/
|   |-- app.js                  # Express middleware and route mounting
|   |-- server.js               # Environment validation and startup
|   |-- config/                 # Database, OAuth, CORS, and JSON configuration
|   |-- constants/              # Roles, statuses, sources, sorting, pagination
|   |-- controllers/            # HTTP request and response handling
|   |-- docs/                   # Markdown API documentation
|   |-- middlewares/            # Auth, ObjectId, logging, and error handling
|   |-- models/                 # Mongoose schemas and Joi validation
|   |-- routes/                 # Express route definitions
|   |-- services/               # Database and booking business logic
|   `-- utils/                  # Pagination, sorting, validation, and helpers
`-- test-race-condition.js      # Standalone booking concurrency script
```

## Response Format

Success responses use the `data` envelope:

```json
{
  "data": {}
}
```

List responses also include pagination:

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

Errors use:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable message",
    "details": []
  }
}
```
