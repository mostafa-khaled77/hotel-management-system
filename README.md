# Hotel Management System API

A RESTful backend API for hotel operations built with **Node.js**, **Express 5**, **MongoDB**, and **Mongoose**. It manages authentication via Google OAuth 2.0 and JWT, room inventory, guest profiles, user accounts, and concurrency-safe room bookings.

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [Architecture Diagram](#architecture-diagram)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [API Documentation](#api-documentation)
- [Authentication & Authorization](#authentication--authorization)
- [Validation & Error Handling](#validation--error-handling)
- [Database](#database)
- [Available Scripts](#available-scripts)
- [Development Notes](#development-notes)
- [Contributing](#contributing)

---

## Overview

Hotel reservation backends need strict consistency around room availability, pricing, guest identity, and booking state transitions. Double-booking a room under concurrent requests or trusting client-submitted pricing and status fields creates operational and financial errors.

This service solves those problems by providing a centralized REST API with:
- **Transactional, conflict-safe reservations** using MongoDB transactions, half-open date-range overlap checks, and optimistic room versioning (`bookingVersion`).
- **Server-side pricing and state enforcement**, ensuring room prices are snapshotted at booking time and booking lifecycles follow strict transitions.
- **Role-separated workflows** for online guests (`user` role) and hotel staff/reception (`admin` role).

**Target Users:**
- **Frontend / Mobile Clients:** Public room browsing, Google OAuth sign-in, online booking creation, personal booking history, and booking cancellation.
- **Hotel Staff & Administrators:** Room management, walk-in/reception booking creation, guest directory search, operational booking filtering, check-in/check-out progression, and user role administration.

---

## Key Features

### Authentication & User Management
- **Google OAuth 2.0** sign-in via Passport (`session: false`), creating new users or linking existing accounts when Google verifies the email.
- **Stateless JWT** issued in an HTTP-only `token` cookie and accepted from either `Authorization: Bearer <token>` or the `token` cookie.
- **Role-based access control** with `admin` and `user` roles.
- Self-service profile viewing and editing (`firstName`, `lastName`, `profileImage`, `phone`).
- Admin user listing (paginated), lookup, deletion (owner or admin), and role updates.

### Room Administration
- Public paginated room listing sorted by `roomNumber` and public single-room lookup.
- Admin-only room creation, partial updates, and deletion.
- Support for `Single` and `Double` room types with unique `roomNumber` enforcement, nightly `price`, `capacity`, optional `floor`, `description`, and `isAvailable` flag.

### Guest Directory
- Admin-only CRUD for operational guest profiles.
- Case-insensitive, regex-escaped search across `firstName`, `lastName`, `email`, and `phone`.
- Configurable sorting (`firstName`, `lastName`, `createdAt`) and pagination.
- Egyptian mobile number validation (`/^01[0125][0-9]{8}$/`) and requirement for at least one contact method (`email` or `phone`) on creation.

### Booking Lifecycle & Concurrency Control
- **Online bookings** (`source: "online"`): automatically resolves or creates a linked `Guest` record from the authenticated user's profile inside the booking transaction.
- **Reception bookings** (`source: "reception"`): allows admins to book for an existing `Guest` ID or create a new unlinked walk-in `Guest` atomically in the same transaction.
- **Overlap & race-condition protection:** combines a Mongoose transaction, optimistic compare-and-increment on `Room.bookingVersion`, and active date-range overlap detection (`[checkInDate, checkOutDate)`).
- **Hotel-timezone past-date checks:** rejects check-in dates earlier than today in `Africa/Cairo`.
- **Server-calculated totals:** snapshots `Room.price` into `pricePerNight` and computes `totalPrice` from stay nights.
- **Lifecycle management:** enforces transitions `confirmed` -> `checked-in` -> `checked-out` (admin) and `confirmed` / `checked-in` -> `cancelled` (booking owner or admin).
- **Operational listing:** admin booking search with multi-value filters (`status`, `source`), exact `room`/`guest` ObjectId filters, sorting, and pagination.

### Security & Platform Infrastructure
- Security headers via `helmet`, restricted origin `cors` with credentials, and request logging via `morgan`.
- Request body size limit (`10kb`) on JSON payloads.
- API rate limiting (`100` requests per `15` minutes) applied to `/api/v1/*`, with an unthrottled `/health` endpoint.
- Fail-fast environment variable validation at startup.

---

## Technology Stack

| Category | Technologies |
| :--- | :--- |
| **Runtime & Framework** | Node.js (CommonJS), Express `^5.2.1`, `express-async-handler` |
| **Database & ODM** | MongoDB (replica set / `mongos` for transactions), Mongoose `^9.10.3` |
| **Authentication & Security** | Passport `^0.7.0`, `passport-google-oauth20`, `jsonwebtoken`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit` |
| **Validation & Status** | Joi `^18.2.9`, `http-status-codes` |
| **Configuration & Utilities** | `dotenv`, `morgan`, `ms` |
| **Tooling & Code Quality** | `eslint`, `@eslint/js`, `prettier`, `nodemon` |

---

## System Architecture

The application follows a **layered monolithic architecture** designed around clear separation of HTTP concerns, input validation, business rules, and persistence:

1. **Startup (`src/server.js`):** Loads `.env`, runs `validateEnv()` to verify required environment variables, connects to MongoDB via `connectionToDB()`, and starts the HTTP server.
2. **Application Pipeline (`src/app.js`):** Applies global middleware (`helmet`, `cors`, `morgan`, `express.json({ limit: '10kb' })`, `cookieParser`, `successResponse`), mounts the root router, and terminates with `notFound` and centralized `errorHandler`.
3. **Routing (`src/routes/`):**
   - `routes/index.js` mounts `/health` and applies `rateLimiter` before mounting `/api/v1`.
   - `routes/v1/index.js` groups resource routers under `/auth`, `/bookings`, `/guests`, `/rooms`, and `/users`.
   - Resource routers attach route-level middleware in order: authentication/authorization (`verifyToken*`) -> parameter checks (`validateObjectId`) -> schema validation (`validateRequest`).
4. **Middlewares (`src/middlewares/`):** Handle JWT extraction/verification, role checks, MongoDB ObjectId format validation, Joi validation, rate limiting, response envelope injection (`res.success`), and error normalization.
5. **Validators (`src/validators/`):** Standalone Joi schemas decoupled from Mongoose models. `validateRequest` reads `req[property]`, runs Joi validation, and stores sanitized/converted output in `res.locals.validatedData` (avoiding mutation of Express 5's read-only `req.query`).
6. **Controllers (`src/controllers/`):** Thin HTTP adapters wrapped in `express-async-handler` that extract `req.user`, `req.params.id`, `res.locals.validatedData` (or `req.query` on unvalidated pagination-only routes), call a single service function, and send the HTTP response.
7. **Services (`src/services/`):** Own all domain rules, transactions, queries, pagination/sorting/filtering orchestration, and business error throwing via `AppError`.
8. **Models (`src/models/`):** Pure Mongoose schemas, schema-level constraints, compound indexes, and the shared `toJSONPlugin` (mapping `_id` to `id` and stripping `__v`).

---

## Architecture Diagram

### Request Lifecycle

```mermaid
flowchart LR
    Client["HTTP Client"] --> GlobalMW["Global Middleware: helmet, cors, morgan, json, cookieParser, successResponse"]
    GlobalMW --> Router{"Route Match"}

    Router -->|"GET /health"| Health["health.routes.js"]
    Router -->|"/api/v1/*"| Limiter["rateLimiter: 100 req per 15m"]

    Limiter --> AuthMW["verifyToken / verifyTokenAndAdmin / verifyTokenAndAuthorization"]
    AuthMW --> ParamMW["validateObjectId when :id present"]
    ParamMW --> ValMW["validateRequest: Joi to res.locals.validatedData"]
    ValMW --> Ctrl["Controller via asyncHandler"]
    Ctrl --> Svc["Service Layer: Business Logic, Transactions, Filters, Pagination, Sort"]
    Svc --> Model["Mongoose Models: Schemas & Indexes"]
    Model --> DB[("MongoDB")]

    Health -->|"res.success"| Client
    Ctrl -->|"res.success / 204"| Client

    AuthMW -.->|"401 / 403 AppError"| ErrMW
    ParamMW -.->|"400 INVALID_ID"| ErrMW
    ValMW -.->|"400 VALIDATION_ERROR"| ErrMW
    Svc -.->|"AppError / Mongo 11000"| ErrMW
    Router -.->|"notFound 404"| ErrMW
    ErrMW["errorHandler Middleware"] --> Client
```

### Database Entity Relationships

```mermaid
erDiagram
    USER {
        ObjectId id PK
        string googleId UK
        string firstName
        string lastName
        string email UK
        string profileImage
        string phone
        string role
    }
    GUEST {
        ObjectId id PK
        ObjectId user FK
        string firstName
        string lastName
        string email UK
        string phone
    }
    ROOM {
        ObjectId id PK
        string roomType
        number roomNumber UK
        number price
        number capacity
        number floor
        string description
        boolean isAvailable
        number bookingVersion
    }
    BOOKING {
        ObjectId id PK
        ObjectId guest FK
        ObjectId room FK
        date checkInDate
        date checkOutDate
        number guestsCount
        number pricePerNight
        number totalPrice
        string status
        string paymentStatus
        string source
        string notes
    }

    USER ||--o| GUEST : "optional 1:1 link via Guest.user"
    GUEST ||--o{ BOOKING : "has bookings"
    ROOM ||--o{ BOOKING : "reserved in"
```

---

## Project Structure

```text
hotel-management-system/
├── docs/
│   └── api/
│       └── postman/                         # Postman collection and local environment files
├── src/
│   ├── config/                              # Environment, database, CORS, Passport, and Mongoose plugins
│   │   ├── cors.js                          # CORS origin whitelist and credentials configuration
│   │   ├── db.js                            # Mongoose connection helper
│   │   ├── passport.js                      # Google OAuth 2.0 strategy configuration
│   │   ├── toJSON.plugin.js                 # Shared Mongoose JSON transform (_id -> id, removes __v)
│   │   └── validateEnv.js                   # Startup required environment variable verification
│   ├── constants/                           # Frozen enums and shared configuration constants
│   │   ├── bookingSort.js                   # Allowed sort fields and defaults for bookings
│   │   ├── errorCodes.js                    # Canonical error code constants
│   │   ├── guestSort.js                     # Allowed sort fields and defaults for guests
│   │   ├── pagination.js                    # DEFAULT_PAGE, DEFAULT_LIMIT, MAX_LIMIT
│   │   ├── roles.js                         # User role constants (admin, user)
│   │   └── status.js                        # Booking status, paymentStatus, and source enums
│   ├── controllers/                         # Express route handlers
│   │   ├── authController.js
│   │   ├── bookingController.js
│   │   ├── guestController.js
│   │   ├── roomController.js
│   │   └── userController.js
│   ├── docs/                                # Detailed API contract documentation per module
│   │   ├── api.md
│   │   ├── auth.md
│   │   ├── booking.md
│   │   ├── guest.md
│   │   ├── room.md
│   │   └── users.md
│   ├── middlewares/                         # Reusable Express middlewares
│   │   ├── errorHandler.js                  # 404 notFound and centralized error handler
│   │   ├── rateLimiter.js                   # Rate limiter for /api/v1
│   │   ├── successResponse.js               # Attaches res.success() helper
│   │   ├── validateObjectId.js              # Checks :id with mongoose.isObjectIdOrHexString
│   │   ├── validateRequest.js               # Runs Joi schema and stores value in res.locals.validatedData
│   │   └── verifyToken.js                   # JWT verification and role/ownership middlewares
│   ├── models/                              # Mongoose schemas and indexes
│   │   ├── booking.model.js
│   │   ├── guest.model.js
│   │   ├── room.model.js
│   │   └── user.model.js
│   ├── routes/                              # Express routers
│   │   ├── index.js                         # Root router (/health and /api/v1)
│   │   ├── health.routes.js                 # Health check endpoint
│   │   └── v1/                              # Version 1 resource routers
│   │       ├── index.js
│   │       ├── auth.js
│   │       ├── booking.js
│   │       ├── guest.js
│   │       ├── room.js
│   │       └── user.js
│   ├── services/                            # Business logic and database operations
│   │   ├── auth.service.js
│   │   ├── booking.service.js
│   │   ├── guest.service.js
│   │   ├── room.service.js
│   │   └── user.service.js
│   ├── utils/                               # Pure helpers, error classes, and query builders
│   │   ├── AppError.js                      # Custom operational error class
│   │   ├── bookingFilter.js                 # Builds MongoDB filter for bookings
│   │   ├── date.utils.js                    # Africa/Cairo current date helper
│   │   ├── guestFilter.js                   # Regex-escaped search filter for guests
│   │   ├── jwt.js                           # JWT token generator
│   │   ├── pagination.js                    # Safe integer pagination parser and capper
│   │   ├── sort.js                          # Sort query parser and field whitelist validator
│   │   └── validationError.js               # Converts Joi errors into AppError(400)
│   ├── validators/                          # Joi validation schemas per resource
│   │   ├── booking.validator.js
│   │   ├── guest.validator.js
│   │   ├── room.validator.js
│   │   └── user.validator.js
│   ├── app.js                               # Express app configuration
│   └── server.js                            # Application entry point
├── .env.example                             # Example environment file
├── .gitignore
├── .prettierrc.json                         # Code formatting rules
├── data.js                                  # Seed data (rooms, guests, default admin)
├── eslint.config.js                         # ESLint flat config for CommonJS Node.js
├── package.json
├── package-lock.json
├── seeder.js                                # CLI script for seeding/clearing development data
└── test-race-condition.js                   # Standalone manual booking concurrency check script
```

---

## Getting Started

### Prerequisites

- **Node.js** and **npm** (an exact Node version is not pinned in `package.json`; modern LTS such as Node 18+ or 20+ is recommended).
- **MongoDB** configured as a **replica set** (or `mongos`), which is required for Mongoose transactions used during booking creation.
- **Google Cloud OAuth 2.0** Web Application credentials (Client ID, Client Secret, and authorized redirect URI).

### Installation

1. Clone the repository and enter the project directory:
   ```bash
   git clone https://github.com/mostafa-khaled77/hotel-management-system.git
   cd hotel-management-system
   ```

2. Install dependencies:
   ```bash
   npm ci
   ```

3. Create a `.env` file from `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Fill in all required variables and add `FRONTEND_URL` manually (it is not included in `.env.example`, yet `validateEnv` requires it at startup). See [Environment Variables](#environment-variables) for details.

### Seed Development Data (Optional)

`seeder.js` connects to `MONGO_URI` and populates initial records from `data.js`:

```bash
node seeder.js -import-admin     # Creates default admin (if missing) and prints a JWT
node seeder.js -import-rooms     # Inserts sample rooms
node seeder.js -import-guests    # Inserts sample guests
node seeder.js -delete-rooms     # Deletes all rooms
```

> **Note:** `defaultAdmin` in `data.js` uses a placeholder `googleId` for local development/testing only and should not be used in production.

### Running Locally

Start the development server with Nodemon:

```bash
npm start
```

The server validates environment variables, connects to MongoDB, and listens on the configured `PORT` (`5000` in `.env.example`; `validateEnv()` rejects a missing or empty `PORT` before the `|| 5000` fallback in `src/server.js`). Verify the service is up via:

```http
GET http://localhost:5000/health
```

---

## Environment Variables

Startup validation in [`src/config/validateEnv.js`](./src/config/validateEnv.js) requires the following variables (missing any of them throws an error and prevents server startup):

| Variable | Required | Purpose | Safe Example Value |
| :--- | :---: | :--- | :--- |
| `PORT` | Yes | HTTP port the server listens on | `5000` |
| `MONGO_URI` | Yes | MongoDB connection string (replica set required for transactions) | `mongodb://127.0.0.1:27017/hotelSystemManagementDB` |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth 2.0 client identifier | `your-google-client-id.apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth 2.0 client secret | `your_google_client_secret` |
| `GOOGLE_CALLBACK_URL` | Yes | Exact redirect URI registered in Google Cloud Console | `http://localhost:5000/api/v1/auth/google/callback` |
| `JWT_SECRET` | Yes | Secret key used to sign and verify JWTs | `replace_with_a_long_random_secret` |
| `JWT_EXPIRES_IN` | Yes | Token & cookie expiration duration (`jsonwebtoken` / `ms` format) | `30d` |
| `FRONTEND_URL` | Yes | Allowed CORS origin (with credentials enabled) | `http://localhost:3000` |
| `NODE_ENV` | No | Controls `secure` flag on the `token` cookie (`true` when `production`) | `development` |

---

## API Documentation

- **Health Check URL:** `/health`
- **API Base URL:** `/api/v1`

Detailed endpoint specifications, request/response payloads, and business rules are maintained in `src/docs/` and Postman assets:
- [Shared API Contract](./src/docs/api.md)
- [Authentication Docs](./src/docs/auth.md)
- [Rooms Docs](./src/docs/room.md)
- [Guests Docs](./src/docs/guest.md)
- [Users Docs](./src/docs/users.md)
- [Bookings Docs](./src/docs/booking.md)
- [Postman Collection](./docs/api/postman/hotel-management-system.postman_collection.json) & [Local Environment](./docs/api/postman/hotel-management-system.postman_environment.json)

### Endpoints Summary

#### Health
| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Returns service health status and ISO timestamp |

#### Auth (`/api/v1/auth`)
| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/auth/google` | Public | Initiates Google OAuth 2.0 consent flow |
| `GET` | `/api/v1/auth/google/callback` | Public | Handles OAuth callback, sets `token` cookie, returns user profile |
| `GET` | `/api/v1/auth/login-failed` | Public | Returns `401 UNAUTHORIZED` on OAuth failure or cancellation |

#### Users (`/api/v1/users`)
| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/users/me` | Authenticated | Get the current authenticated user's profile |
| `PATCH` | `/api/v1/users/updateUser` | Authenticated | Update current user's `firstName`, `lastName`, `profileImage`, or `phone` |
| `GET` | `/api/v1/users` | Admin | List all users (`page`, `limit`) |
| `GET` | `/api/v1/users/:id` | Admin | Get a single user by ID |
| `DELETE` | `/api/v1/users/:id` | Owner or Admin | Delete a user (`204 No Content`) |
| `PATCH` | `/api/v1/users/:id/role` | Admin | Update a user's role (`admin` or `user`) |

#### Rooms (`/api/v1/rooms`)
| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/rooms` | Public | List rooms ordered by `roomNumber` (`page`, `limit`) |
| `GET` | `/api/v1/rooms/:id` | Public | Get room details by ID |
| `POST` | `/api/v1/rooms` | Admin | Create a new room (`201 Created`) |
| `PATCH` | `/api/v1/rooms/:id` | Admin | Partially update a room |
| `DELETE` | `/api/v1/rooms/:id` | Admin | Delete a room (`204 No Content`) |

#### Guests (`/api/v1/guests`)
| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/guests` | Admin | Search (`search`), sort (`sort`), and paginate (`page`, `limit`) guests |
| `POST` | `/api/v1/guests` | Admin | Create a guest (`201 Created`) |
| `GET` | `/api/v1/guests/:id` | Admin | Get guest details by ID |
| `PATCH` | `/api/v1/guests/:id` | Admin | Partially update a guest |
| `DELETE` | `/api/v1/guests/:id` | Admin | Delete a guest (`204 No Content`) |

#### Bookings (`/api/v1/bookings`)
| Method | Path | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/bookings/online` | Authenticated | Create an online booking for the authenticated user (`201 Created`) |
| `POST` | `/api/v1/bookings/reception` | Admin | Create a walk-in/reception booking using a Guest ID or new Guest object (`201 Created`) |
| `GET` | `/api/v1/bookings/my-bookings` | Authenticated | List bookings belonging to the current user (`page`, `limit`) |
| `GET` | `/api/v1/bookings` | Admin | List all bookings with filters (`status`, `source`, `room`, `guest`), `sort`, and pagination |
| `PATCH` | `/api/v1/bookings/:id/status` | Admin | Transition booking status (`confirmed` -> `checked-in` -> `checked-out`) |
| `PATCH` | `/api/v1/bookings/:id/cancel` | Owner or Admin | Cancel an eligible (`confirmed` or `checked-in`) booking |

---

## Authentication & Authorization

### Authentication Flow
1. Clients redirect users to `GET /api/v1/auth/google` (`profile` and `email` scopes).
2. Passport invokes `findOrCreateGoogleUser` (`src/services/auth.service.js`):
   - Rejects profiles missing an email (`400 BAD_REQUEST`).
   - Looks up existing users by `googleId` or `email`. If an email-matched account has no `googleId`, it attaches `googleId` only when Google reports the email as verified.
   - Creates a new `User` with default role `user` if none exists.
3. `googleCallback` signs a JWT containing `{ id, role }` using `JWT_SECRET` and `JWT_EXPIRES_IN`, sets it in an HTTP-only cookie named `token` (`sameSite: 'lax'`, `secure: NODE_ENV === 'production'`, `maxAge: ms(JWT_EXPIRES_IN)`), and returns the user object (the raw JWT is not echoed in the JSON body).

### Token Extraction & Roles
`src/middlewares/verifyToken.js` authenticates protected routes by checking:
1. `Authorization: Bearer <token>` header (case-insensitive `Bearer` scheme), or
2. `req.cookies.token` fallback when no valid `Bearer <token>` is extracted from the `Authorization` header.

Authorization middlewares enforce:
- `verifyToken`: any valid authenticated user.
- `verifyTokenAndAdmin`: requires `req.user.role === 'admin'`, otherwise returns `403 FORBIDDEN`.
- `verifyTokenAndAuthorization`: allows access if `req.user.id === req.params.id` or `req.user.role === 'admin'`.
- Booking cancellation performs resource-level ownership verification in `booking.service.js` by resolving `booking.guest.user` against `req.user.id`.

---

## Validation & Error Handling

### Input Validation
- **Request Schemas (`src/validators/`):** Body-accepting write endpoints and validated query routes use `validateRequest(schema, property)` (`'body'` by default, `'query'` for `GET /guests` and `GET /bookings`).
- **Express 5 Compatibility:** Rather than mutating Express 5's read-only `req.query`, `validateRequest` attaches Joi's validated, trimmed, and type-converted output to `res.locals.validatedData`.
- **ObjectId Validation:** `validateObjectId` validates `:id` route parameters using `mongoose.isObjectIdOrHexString(id)`, rejecting invalid formats (including arbitrary 12-character non-hex strings) with `400 INVALID_ID`.
- **Pagination & Sorting:**
  - Defaults in `src/constants/pagination.js`: `page = 1`, `limit = 20`, `MAX_LIMIT = 100` (requests exceeding `100` are capped at `100`).
  - `src/utils/pagination.js` enforces positive safe integers (`Number.isSafeInteger`) and safe `skip` bounds.
  - `src/utils/sort.js` enforces module-specific sort field whitelists (`bookingSort.js`, `guestSort.js`).

### Response Envelopes

**Success (single resource):**
```json
{
  "data": {
    "id": "66a1b2c3d4e5f67890123456"
  }
}
```

**Success (paginated list):**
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
*(Delete operations return `204 No Content` with an empty body.)*

**Error (`src/middlewares/errorHandler.js`):**
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation Failed !",
    "details": [
      {
        "field": "roomType",
        "message": "\"roomType\" must be one of [Single, Double]"
      }
    ]
  }
}
```

### Error Mapping & Codes
`errorHandler.js` and supporting middlewares handle errors as follows:
- Unmatched routes (`notFound`) -> `404 NOT_FOUND` with `details: []` (via `AppError`).
- `AppError` instances -> `err.statusCode`, `err.code`, `err.message`, `err.details` (`[]` by default, or field-level `{ field, message }` array for validation errors).
- MongoDB duplicate-key errors (`err.code === 11000`) -> `409 CONFLICT` with `DUPLICATE_KEY`, `"<field> already exists."`, and `details: []`.
- All other unexpected errors -> `500 INTERNAL_SERVER_ERROR` with `"Something went wrong."` and `details: []` (logged server-side via `console.error`, never leaked to clients).
- `rateLimiter.js` -> `429 TOO_MANY_REQUESTS` (`details: null`).

Defined codes in `src/constants/errorCodes.js`:
`VALIDATION_ERROR`, `INVALID_ID`, `NOT_FOUND`, `DUPLICATE_KEY`, `INTERNAL_SERVER_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `BAD_REQUEST`, `CONFLICT`, `INVALID_BOOKING_STATUS`, `TOO_MANY_REQUESTS`.

---

## Database

- **Engine:** MongoDB connected through Mongoose (`src/config/db.js`).
- **Transaction Requirement:** Booking creation runs inside `session.withTransaction(...)`, which requires a MongoDB replica set or `mongos` deployment.
- **Serialization & Timestamps:** Every model enables `timestamps: true` (`createdAt`, `updatedAt`) and applies `toJSONPlugin` (`src/config/toJSON.plugin.js`), converting `_id` to `id` and removing `_id` and `__v`.

### Models, Constraints & Indexes

| Model | Key Fields & Constraints | Indexes |
| :--- | :--- | :--- |
| **User** | `googleId` (required), `email` (required, lowercase), `role` (`admin` \| `user`, default `user`), optional `firstName`, `lastName`, `profileImage` (default `''`), `phone` (default `''`) | Unique `googleId`; unique `email` |
| **Guest** | `user` (nullable `ObjectId` ref `User`), `firstName` & `lastName` (required), `email` (lowercase), `phone` | Unique sparse `email`; unique partial index on `user` (`$type: 'objectId'`), permitting multiple unlinked walk-in guests with `user: null` |
| **Room** | `roomType` (`Single` \| `Double`), `roomNumber` (`>= 1`), `price` (`>= 0`), `capacity` (`>= 1`), `floor`, `description`, `isAvailable` (default `true`), `bookingVersion` (`select: false`, default `0`) | Unique `roomNumber` |
| **Booking** | `guest` (ref `Guest`), `room` (ref `Room`), `checkInDate`, `checkOutDate` (`> checkInDate`), `guestsCount` (integer `>= 1`), `pricePerNight`, `totalPrice`, `status` (`confirmed` \| `checked-in` \| `checked-out` \| `cancelled`), `paymentStatus` (`unpaid` \| `paid` \| `refunded`), `source` (`online` \| `reception`), `notes` | `{ room: 1, checkInDate: 1, checkOutDate: 1 }`; `{ room: 1, status: 1, checkInDate: 1, checkOutDate: 1 }`; `{ guest: 1, createdAt: -1 }`; `{ status: 1, checkInDate: 1 }` |

---

## Available Scripts

Defined in `package.json`:

| Command | Action | Description |
| :--- | :--- | :--- |
| `npm start` | `nodemon src/server.js` | Starts the API server with hot-reload in development |
| `npm run lint` | `eslint .` | Runs ESLint across the repository |
| `npm run format` | `prettier --write "src/**/*.js"` | Formats JavaScript source files inside `src/` |

> **Testing Status:** No automated test runner is configured in `package.json`. A standalone manual concurrency check script exists at [`test-race-condition.js`](./test-race-condition.js) (requires configuring a local room ID, dates, and bearer token before execution).

---

## Development Notes

- **Concurrency & Double-Booking Prevention:** Inside a transaction, `createBookingCore` (`src/services/booking.service.js`) verifies `room.isAvailable` and `room.capacity`, performs a conditional `Room.findOneAndUpdate` comparing and incrementing `bookingVersion` (handling legacy `0` or `null`), and then checks for overlapping active bookings (`status !== 'cancelled'`, `checkInDate < requestedCheckOut`, `checkOutDate > requestedCheckIn`) using half-open `[checkInDate, checkOutDate)` intervals.
- **Timezone-Aware Booking Dates:** Input dates use strict `YYYY-MM-DD` format validated for real calendar dates and normalized to UTC midnight. "Today" for past-date rejection is computed dynamically in `Africa/Cairo` (`src/utils/date.utils.js`) on each booking request.
- **On-Demand Online Guest Resolution:** Online users do not have a `Guest` document pre-created on sign-up. A `Guest` is created on their first booking only after verifying `firstName` and `lastName` are non-empty on their `User` profile.
- **Module Docs vs. Route Layout:** Detailed endpoint contracts in `src/docs/` predate the move from `src/routes/*.js` to `src/routes/v1/*.js` and the latest validation refactors; refer to `src/routes/v1/` and `src/validators/` as the source of truth when discrepancies appear.

---

## Contributing

1. Fork the repository and create a feature or fix branch from `main`:
   ```bash
   git checkout -b feat/your-change
   ```
2. Follow the existing CommonJS layered structure, Prettier formatting (`.prettierrc.json`), and ESLint rules (`eslint.config.js`).
3. Run code quality checks before committing:
   ```bash
   npm run lint
   npm run format
   ```
4. Open a pull request describing the change, affected endpoints/modules, and verification steps.
