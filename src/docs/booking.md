# Booking Module Architectural Contract

This document defines the architecture, persistence contract, business rules, and HTTP API for the Hotel Management System booking module. It distinguishes currently implemented behavior from functionality absent from the current implementation.

## 1. Overview and architecture

The Booking module connects a `Room` to the operational `Guest` who will stay there for a specified date range. A booking is the source of truth for date-specific room occupancy; a room's `isAvailable` flag alone is not sufficient to determine whether it is available for a particular stay.

Bookings enter the system through two sources:

| Source | Caller and flow | Guest handling |
| --- | --- | --- |
| `online` | An authenticated user submits a booking request through the website. | Resolve or create the user's `Guest` profile on demand, then associate it with the booking. |
| `reception` | An authenticated `Admin` creates a booking for a walk-in guest or assists a guest at reception. | The Admin provides guest details or selects an existing Guest profile. |

Both entry points use the same availability, capacity, date, and pricing rules. The client chooses a room and requested stay dates; the server validates the request and creates the booking. The `source` field records which flow created the record and is assigned by the server, not trusted from the request body.

### Online guest auto-resolution

For an authenticated online request, the service calls `ensureGuestForBookingService(userId)` to resolve the Guest profile:

1. Load the authenticated User's `firstName`, `lastName`, `email`, and `phone`.
2. Reject the booking if the User does not exist or either name is blank after trimming.
3. Look up the Guest associated with that User. If one exists, reuse it without refreshing its details.
4. Otherwise, create a linked Guest using the User's details and associate it with that User.
5. Use the resulting Guest ID on the booking. This on-demand strategy avoids creating Guest records for website visitors who never book.

The name check happens before the existing-Guest lookup, so even a User who already has a Guest record cannot book while either name is missing or blank. The current User schema has no first- or last-name defaults. The resolver does not derive names from `userName` or create placeholder names.

The Guest schema declares a partial unique index for `user` and a unique sparse index for `email`. The `user` index applies only to ObjectId values, allowing multiple unlinked reception Guests with `user: null`.

Duplicate-key errors during Guest creation propagate as `409 DUPLICATE_KEY`. The booking service does not recover by reloading a Guest after such an error.

### Reception and walk-in guest resolution

An Admin may provide a guest's details to create a Guest profile or select an existing Guest profile.

A profile created for a walk-in guest without an online account has `user: null`; it is not linked to an arbitrary website account.

The reception flow supports two forms of `guest`:

- A string containing the 24-character hexadecimal ID of an existing Guest.
- An object containing new Guest details. For a new Guest object, `firstName` and `lastName` are required, and at least one of `email` or `phone` must be supplied. A supplied phone must match the Guest create rule `01[0125]` followed by eight digits.

The phone rule also permits an empty string or `null`. The Guest creation and Booking creation occur in the same transaction.

## 2. Mongoose booking schema contract

The Booking model uses timestamps and the project's standard JSON transformation so serialized documents expose `id` and omit internal MongoDB fields.

| Field | Type | Required | Constraints and behavior |
| --- | --- | --- | --- |
| `guest` | `ObjectId`, ref `Guest` | Yes | Operational guest staying in the room. Set by the server-side booking flow. |
| `room` | `ObjectId`, ref `Room` | Yes | Room reserved for the stay. Set from the validated request. |
| `checkInDate` | `Date` | Yes | Inclusive beginning of the stay. |
| `checkOutDate` | `Date` | Yes | Exclusive end of the stay; must be later than `checkInDate`. |
| `guestsCount` | `Number` | Yes | Integer, minimum `1`, and no greater than the selected room's `capacity`. |
| `pricePerNight` | `Number` | Yes | Non-negative snapshot of the Room's current nightly price. |
| `totalPrice` | `Number` | Yes | Calculated by the server as stay nights multiplied by `pricePerNight`. |
| `status` | `String` | No | Enum: `confirmed`, `checked-in`, `checked-out`, `cancelled`; default `confirmed`. |
| `paymentStatus` | `String` | No | Enum: `unpaid`, `paid`, `refunded`; default `unpaid`. |
| `source` | `String` | Yes | Enum: `online`, `reception`; assigned by the corresponding server-side flow. |
| `notes` | `String` | No | Optional trimmed booking notes. |

`totalPrice` uses the Room's server-side `price` field as its `pricePerNight`. The service computes the number of nights from the normalized stay dates. Clients must not submit or override `pricePerNight`, `totalPrice`, `status`, `paymentStatus`, or `source` during booking creation.

If rates later become date-dependent, the pricing contract and persistence model must be extended rather than trusting a client-supplied price.

### Indexes

The Booking schema declares the following non-unique indexes:

```js
BookingSchema.index({ room: 1, checkInDate: 1, checkOutDate: 1 });
BookingSchema.index({ room: 1, status: 1, checkInDate: 1, checkOutDate: 1 });
BookingSchema.index({ guest: 1, createdAt: -1 });
BookingSchema.index({ status: 1, checkInDate: 1 });
```

The room/date indexes narrow candidate bookings for overlap checks; the guest index supports a guest's booking history, and the status/date index supports operational lists.

MongoDB cannot express arbitrary interval exclusion with a standard unique index. Therefore, the indexes improve lookup performance but do not alone prevent concurrent overlapping reservations. Booking writes also use a per-Room version-based conditional update inside a transaction.

These are schema declarations; this document does not verify whether the indexes have been created in a particular MongoDB database.

## 3. API contract

Base path: `/api/v1/bookings`.

The following table shows which endpoints currently exist. The code does not establish whether absent endpoints are planned.

| Method and path | Access | Status |
| --- | --- | --- |
| `POST /api/v1/bookings/online` | Authenticated caller with a valid JWT | Implemented |
| `POST /api/v1/bookings/reception` | Admin only | Implemented |
| `GET /api/v1/bookings` | Admin only | Implemented |
| `GET /api/v1/bookings/my-bookings` | Authenticated user | Implemented |
| `GET /api/v1/bookings/:id` | Not implemented | Not implemented |
| `PATCH /api/v1/bookings/:id/status` | Admin only | Implemented |
| `PATCH /api/v1/bookings/:id/cancel` | Booking owner or Admin | Implemented |

Authentication follows the existing middleware conventions:

- `verifyToken` accepts a valid `Authorization: Bearer <token>` header or the `token` cookie when the Authorization header is absent.
- `verifyTokenAndAdmin` restricts access to Admin users.

The online booking route uses `verifyToken`. It does not restrict the caller to a particular role. The controller obtains the User ID from `req.user.id`; the client does not choose the User or Guest association.

The reception booking route, admin booking listing, and booking status update route use `verifyTokenAndAdmin`.

The cancellation route uses `verifyToken` because both authenticated booking owners and Admin users can cancel bookings. The service enforces resource-level authorization:
- A regular user can cancel only a booking associated with their Guest profile.
- An Admin can cancel any booking, including online and reception bookings.

Success and error payloads follow the shared envelopes in [`api.md`](./api.md).

**Current validation-error caveat:** Joi schema failures in this module are passed to the shared `validationError` utility. That utility currently calls the Joi error's `details` array as though it were a function, causing a `TypeError`; the error handler consequently returns `500 INTERNAL_SERVER_ERROR` with the generic message and empty details instead of the expected `400 VALIDATION_ERROR`. This affects invalid creation bodies, invalid filter queries, and invalid booking status-update bodies. Pagination and sort errors are raised separately as `AppError`s and do return `400 VALIDATION_ERROR`.

### Booking creation

The online request body contains booking choices, not identity or trusted financial/state fields.

Example:

```json
{
  "room": "66a1b2c3d4e5f67890123456",
  "checkInDate": "2027-01-15",
  "checkOutDate": "2027-01-18",
  "guestsCount": 1,
  "notes": "Late arrival"
}
```

The server derives `guest` from the authenticated User and sets `source` to `online`.

The online Joi schema accepts only these fields:

| Field | Rule |
| --- | --- |
| `room` | Required 24-character hexadecimal ObjectId string. |
| `checkInDate` | Required exact `YYYY-MM-DD` string; must be a real calendar date. |
| `checkOutDate` | Required exact `YYYY-MM-DD` string; must be a real calendar date later than check-in. |
| `guestsCount` | Required integer, minimum `1`; Joi's default conversion may also accept a numeric string. |
| `notes` | Optional trimmed string; an empty string is allowed. |

Unknown fields are rejected by Joi. The client cannot set `guest`, `source`, `status`, `paymentStatus`, `pricePerNight`, or `totalPrice`. Due to the shared validation-error caveat above, a request containing an unknown field currently returns `500`, not `400`.

Both date strings are parsed as UTC midnight after a calendar-date round-trip check. The service rejects a check-in date earlier than the current `Africa/Cairo` calendar date with `400 BAD_REQUEST`.

Joi validates the online `room` value's hexadecimal format and length. A valid ObjectId that does not match a Room returns `404 NOT_FOUND`.

The reception request body may identify an existing Guest or provide details for a new walk-in profile.

Example with a new Guest:

```json
{
  "guest": {
    "firstName": "Sam",
    "lastName": "Taylor",
    "email": "sam.taylor@example.com",
    "phone": "01012345678"
  },
  "room": "66a1b2c3d4e5f67890123456",
  "checkInDate": "2027-01-15",
  "checkOutDate": "2027-01-18",
  "guestsCount": 1,
  "notes": "Walk-in"
}
```

The reception schema accepts:

- `guest`: Required 24-character hexadecimal Guest ID string or object containing new Guest details.
- `room`: Required 24-character hexadecimal ObjectId string.
- `checkInDate` and `checkOutDate`: The same exact date rules as online booking.
- `guestsCount`: Required integer, minimum `1`; Joi's default conversion may also accept a numeric string.
- `notes`: Optional trimmed string; an empty string is accepted. For a new Guest object, `firstName` and `lastName` are required and at least one of `email` or `phone` must be present. A supplied phone must match `01[0125]` followed by eight digits, or be an empty string or `null`.

When `guest` is a well-formed ID string, the service requires the referenced Guest to exist. An invalid Guest ID string is rejected by Joi, but currently reaches the `500` validation-error behavior described above; the service's own `400 BAD_REQUEST` invalid-ID branch is not normally reached through this validated route.

Like the online route, the reception Joi schema validates the Room ID's hexadecimal format and 24-character length before lookup. A malformed Room ID fails Joi validation and, because of the shared validation-error caveat above, currently returns `500 INTERNAL_SERVER_ERROR` rather than a Mongoose cast error. A well-formed ID that does not match a Room returns `404 NOT_FOUND`.

The request must not set the booking's `source`, `status`, `paymentStatus`, `pricePerNight`, or `totalPrice`, or set a Guest's `user` reference. Joi rejects unknown fields, but those validation failures currently return `500` as described above.

The server sets the Booking source to `reception`. An inline Guest object is created in the same transaction as the Booking; a Guest ID reuses an existing record.

### List bookings

`GET /api/v1/bookings` is restricted to Admin users.

The endpoint supports pagination, filtering, and sorting.

#### Query parameters

| Query parameter | Supported value |
| --- | --- |
| `status` | One or more comma-separated values: `confirmed`, `checked-in`, `checked-out`, or `cancelled`. |
| `source` | One or more comma-separated values: `online` or `reception`. |
| `room` | A 24-character hexadecimal Room ObjectId. |
| `guest` | A 24-character hexadecimal Guest ObjectId. Filters bookings associated with the specified Guest. |
| `page` | Positive integer; defaults to `1`. |
| `limit` | Positive integer; defaults to `20`; values above `100` are capped at `100`. |
| `sort` | One or more comma-separated supported sort fields, optionally prefixed with `-` for descending order. |

Status and source filters accept comma-separated lists and compare against any listed value.

The `room` and `guest` filters accept valid 24-character hexadecimal MongoDB ObjectIds. If the supplied ID is correctly formatted but does not exist in the database, the endpoint still succeeds and returns an empty `data` array with zero pagination totals. It does not verify that the referenced Room or Guest document exists before querying bookings.

The `guest` filter allows Admin users to retrieve bookings associated with a specific Guest profile. It expects a Guest ObjectId, not a User ObjectId. It does not resolve a User ID to its associated Guest profile.

Invalid ObjectId formats fail Joi validation and currently return `500 INTERNAL_SERVER_ERROR` because of the shared validation-error caveat above.

Date filtering is not implemented for this endpoint.


#### Sorting

The supported sort fields are:

- `createdAt`
- `checkInDate`
- `checkOutDate`
- `totalPrice`

Prefix a field with `-` for descending order; omit the prefix for ascending order. Multiple fields can be comma-separated.

The default sort is `-createdAt`, returning the newest bookings first.

#### Examples

List all bookings:

```http
GET /api/v1/bookings
Authorization: Bearer <admin-token>
```

Filter by multiple statuses:

```http
GET /api/v1/bookings?status=confirmed,checked-in
Authorization: Bearer <admin-token>
```


Filter by source and a specific Guest:

```http
GET /api/v1/bookings?source=online&guest=66a1b2c3d4e5f67890123457
Authorization: Bearer <admin-token>
```

This returns only online bookings associated with the specified Guest profile.

To retrieve all bookings associated with a specific Guest, omit the `source` parameter:

```http
GET /api/v1/bookings?guest=66a1b2c3d4e5f67890123457
Authorization: Bearer <admin-token>
```


For descending sort, prefix the field with `-`, for example `sort=-totalPrice`.

#### Success response

Successful requests return the standard response envelope with a `data` array and a `pagination` object.

The `guest` and `room` fields are populated objects, not ObjectId strings.

Example:

```json
{
  "data": [
    {
      "id": "66a1b2c3d4e5f67890123456",
      "guest": {
        "id": "66a1b2c3d4e5f67890123457",
        "firstName": "Mostafa",
        "lastName": "Khalid",
        "email": "mostafa@example.com",
        "phone": "01012345678"
      },
      "room": {
        "id": "66a1b2c3d4e5f67890123458",
        "roomNumber": 103,
        "price": 150,
        "isAvailable": true
      },
      "checkInDate": "2027-01-15T00:00:00.000Z",
      "checkOutDate": "2027-01-18T00:00:00.000Z",
      "guestsCount": 2,
      "pricePerNight": 150,
      "totalPrice": 450,
      "status": "confirmed",
      "paymentStatus": "unpaid",
      "source": "online",
      "notes": "Airport pickup requested",
      "createdAt": "2026-12-09T00:37:49.766Z",
      "updatedAt": "2026-12-09T00:37:49.766Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

The query populates Guest fields `firstName`, `lastName`, `email`, and `phone`, and Room fields `roomNumber`, `price`, and `isAvailable`. The Booking and populated model JSON transformations expose `id` and remove `_id` and `__v`.

When no bookings match the filters, the endpoint returns an empty list:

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

#### Validation and errors

- Invalid status or source values and invalid 24-character Room or Guest ObjectIds fail Joi validation and currently return `500 INTERNAL_SERVER_ERROR` because of the shared validation-error caveat above.
- `page` and `limit` must be positive integers; otherwise the endpoint returns `400` with `VALIDATION_ERROR`.
- Unsupported sort fields return `400` with `VALIDATION_ERROR`.
- Missing or invalid JWTs return `401` with `UNAUTHORIZED`.
- Authenticated non-admin users return `403` with `FORBIDDEN`.

### My bookings

`GET /api/v1/bookings/my-bookings` is available to any authenticated caller; it does not restrict access to a particular role.

It returns only bookings associated with the authenticated user's Guest profile. The user cannot provide another User ID or Guest ID to broaden the result set. It accepts `page` and `limit` query parameters using the shared pagination defaults (`page=1`, `limit=20`) and caps `limit` at `100`. Other query parameters, including filters and sort, are ignored. Results are sorted newest first by `createdAt`; each booking's `room` is populated with the Room's default selected fields, while `guest` remains an ObjectId.

If the authenticated User does not have an associated Guest profile, the endpoint returns an empty list rather than creating a Guest as a side effect.

The endpoint returns the standard `{ "data": [...], "pagination": {...} }` envelope. Invalid `page` or `limit` values return `400 VALIDATION_ERROR`.

Example response shape (the populated Room contains its default selected fields; optional Room fields may be absent):

```json
{
  "data": [
    {
      "id": "66a1b2c3d4e5f67890123456",
      "guest": "66a1b2c3d4e5f67890123457",
      "room": {
        "id": "66a1b2c3d4e5f67890123458",
        "roomType": "Single",
        "roomNumber": 103,
        "price": 100,
        "capacity": 1,
        "floor": 1,
        "description": "Single room",
        "isAvailable": true,
        "createdAt": "2026-12-01T10:00:00.000Z",
        "updatedAt": "2026-12-01T10:00:00.000Z"
      },
      "checkInDate": "2027-01-15T00:00:00.000Z",
      "checkOutDate": "2027-01-18T00:00:00.000Z",
      "guestsCount": 1,
      "pricePerNight": 100,
      "totalPrice": 300,
      "status": "confirmed",
      "paymentStatus": "unpaid",
      "source": "online",
      "createdAt": "2026-12-13T10:00:00.000Z",
      "updatedAt": "2026-12-13T10:00:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

### Booking detail

`GET /api/v1/bookings/:id` is not implemented. No booking-detail response shape or booking-ownership policy could be verified from the current routes or services.

### Status and cancellation

Both endpoints are implemented.

#### Update booking status

`PATCH /api/v1/bookings/:id/status` is restricted to Admin users.

The request body is validated using `validateBookingStatusUpdate`.

The service allows only these transitions:

- `confirmed` → `checked-in`
- `checked-in` → `checked-out`

Any other transition returns `409 CONFLICT`.

The update uses a conditional atomic operation based on the booking's current status. If the status changes concurrently, the service returns `409 CONFLICT`.

#### Cancel booking

`PATCH /api/v1/bookings/:id/cancel` accepts authenticated booking owners and Admin users.

The service allows cancellation only from:
- `confirmed` → `cancelled`
- `checked-in` → `cancelled`

A regular user can cancel only their own booking. Ownership is determined through the relationship:

`Booking.guest` → `Guest.user` → authenticated User.

Admins can cancel any booking regardless of its source or owner.

Cancellation is a status update, not a document deletion. The booking remains stored with `status: cancelled`.

Cancelled bookings are excluded from date-overlap checks, allowing the room to be booked again for the same dates, provided the room itself is operationally available.

Attempting to cancel an already cancelled or checked-out booking returns `409 INVALID_BOOKING_STATUS`.

## 4. Core business logic and validations

### Date-range overlap prevention

Each stay is represented as a half-open interval:

`[checkInDate, checkOutDate)`

This permits a guest to check out on the same date another booking checks in.

After normalizing and validating the requested dates, the service searches for a Booking with the same Room and a status other than `cancelled`, using:

```js
{
  room: roomId,
  status: { $ne: "cancelled" },
  checkInDate: { $lt: requestedCheckOutDate },
  checkOutDate: { $gt: requestedCheckInDate }
}
```

An existing Booking overlaps exactly when its check-in is before the requested check-out and its check-out is after the requested check-in.

Every status other than `cancelled` participates in the query, including `confirmed`, `checked-in`, and `checked-out`. The application creates new bookings as `confirmed`. The Admin-only status endpoint supports the documented transitions from `confirmed` to `checked-in` and from `checked-in` to `checked-out`. The cancellation endpoint also supports cancellation from `confirmed` or `checked-in`.

The service rejects a new booking when an overlapping Booking exists.

The availability check and insert are protected against simultaneous requests for the same Room by a transaction and a per-Room conditional version update. A transaction by itself does not necessarily prevent two concurrent interval queries from both observing no conflict.

### Server-side pricing

The service loads the selected Room from the database and calculates:

```js
nights = (checkOutDate - checkInDate) / 86,400,000
totalPrice = nights * room.price
```

The service stores the Room's current nightly price in `pricePerNight` as a snapshot and calculates `totalPrice` on the server.

Both accepted date values are UTC midnight and check-out must be later than check-in, so the current calculation yields a positive whole number of nights.

### Room status and capacity

Before creating a Booking, the service loads the Room and verifies:

- The Room exists.
- `isAvailable` is `true`.
- `guestsCount` is a positive integer.
- `guestsCount` does not exceed the Room's current `capacity`.

A missing Room returns `404 NOT_FOUND`.

A Room marked unavailable returns `409 CONFLICT`.

Exceeding the Room capacity currently returns `400 BAD_REQUEST`, not `422`.

The `room.isAvailable` field is checked but is not changed by booking creation. The version increment does not mark the Room unavailable. Date-specific occupancy is checked from existing Booking records.

### Past-date rule

`checkInDate` must be today or later. "Today" is evaluated in the hotel's timezone, `Africa/Cairo`, not the server's or UTC.

A past `checkInDate` is rejected with `400 BAD_REQUEST`.

The date utility computes the current Cairo date each time the service checks a booking. A running process therefore does not retain yesterday's date after midnight.

Both accepted date strings are parsed as UTC midnight after a calendar-date round-trip check. Stored dates and overlap comparisons use JavaScript `Date` values parsed from UTC-midnight strings.

## 5. Room availability and concurrent requests

The Room schema declares `bookingVersion` as a Number with default `0` and `select: false`.

Both booking flows explicitly select `bookingVersion` and perform a compare-and-increment update inside the transaction.

The current version condition is:

```js
const versionCondition =
    room.bookingVersion === 0 ? { $in: [0, null] } : room.bookingVersion;
```

When the loaded version is `0`, the filter matches a stored `0` or a missing or null version. Otherwise, it matches the exact loaded version.

The service passes this condition, the Room ID, and `isAvailable: true` directly as the `findOneAndUpdate` filter, and increments `bookingVersion`.

If the update returns no Room, the service throws `409 CONFLICT` with the message:

`Room availability has changed. Please try again.`

The version is updated transactionally, so a later error in the same transaction does not commit that increment.

The version is per Room: requests targeting the same Room contend on its versioned document; different Rooms do not share this version check and can run concurrently unless they contend on another shared resource. For example, simultaneous first bookings by the same User can contend on the unique Guest association.

The service has no custom retry loop or retry count. Transaction retries and uncertain commit retries are delegated to the MongoDB driver's `withTransaction()` implementation.

Application-level conflicts, such as the explicit version-update error or an overlap error, are thrown as `AppError`s and are not retried by application code.

MongoDB transactions require a transaction-capable deployment, such as a replica set or `mongos`. The connection code does not configure a transaction fallback.

If an existing Room document lacks a stored `bookingVersion`, the zero-version filter accepts that missing value and increments it on a successful booking. Rooms inserted through the current Mongoose seeder receive the schema default unless defaults are bypassed.

## 6. Booking fields, pricing, and payment

The Mongoose Booking schema contains:

| Field | Behavior |
| --- | --- |
| `guest` | Required ObjectId reference to Guest. Set by the server-side flow. |
| `room` | Required ObjectId reference to Room. Set from the request after validation. |
| `checkInDate`, `checkOutDate` | Required Dates; check-out must be later than check-in. |
| `guestsCount` | Required integer, minimum `1`. |
| `pricePerNight` | Required, non-negative snapshot of the Room's current `price`. |
| `totalPrice` | Required, non-negative server calculation: nights multiplied by `pricePerNight`. |
| `status` | Enum `confirmed`, `checked-in`, `checked-out`, `cancelled`; defaults to `confirmed`. |
| `paymentStatus` | Enum `unpaid`, `paid`, `refunded`; defaults to `unpaid`. |
| `source` | Required enum `online` or `reception`; set from the route used. |
| `notes` | Optional trimmed string. The schema also enables Mongoose `createdAt` and `updatedAt` timestamps. |

The client cannot submit or override the Booking's source, status, payment status, or prices.

The Guest is selected by the online flow or supplied as a Guest ID/new Guest details to the reception flow.

No payment processor or payment-status management endpoint is implemented. New bookings retain the schema defaults `confirmed` and `unpaid`.

The schema declares these non-unique indexes:

```js
{ room: 1, checkInDate: 1, checkOutDate: 1 }
{ room: 1, status: 1, checkInDate: 1, checkOutDate: 1 }
{ guest: 1, createdAt: -1 }
{ status: 1, checkInDate: 1 }
```

These are schema declarations; this documentation does not verify whether the indexes have been created in a particular MongoDB database.

## 7. Responses and errors

### Booking creation responses

On successful online or reception booking creation, the controller returns `201 Created` through the standard `{ "data": ... }` response envelope.

The Booking JSON transform exposes `id` and removes `_id` and `__v`.

The creation response does not populate Room or Guest. Therefore, `room` and `guest` are returned as ObjectId values.

The response includes the created Booking's IDs, dates, guest count, price snapshot, total, status, payment status, source, timestamps, and `notes` when present.

Example:

```json
{
  "data": {
    "id": "66a1b2c3d4e5f67890123456",
    "guest": "66a1b2c3d4e5f67890123457",
    "room": "66a1b2c3d4e5f67890123458",
    "checkInDate": "2027-01-15T00:00:00.000Z",
    "checkOutDate": "2027-01-18T00:00:00.000Z",
    "guestsCount": 1,
    "pricePerNight": 100,
    "totalPrice": 300,
    "status": "confirmed",
    "paymentStatus": "unpaid",
    "source": "online",
    "createdAt": "2026-11-23T12:00:00.000Z",
    "updatedAt": "2026-11-23T12:00:00.000Z"
  }
}
```

### Admin listing response

`GET /api/v1/bookings` returns a populated list. The `guest` and `room` properties are objects because the query populates both references.

The query selects Guest fields `firstName`, `lastName`, `email`, and `phone`, and Room fields `roomNumber`, `price`, and `isAvailable`.

Example response shape:

```json
{
  "data": [
    {
      "id": "66a1b2c3d4e5f67890123456",
      "guest": {
        "id": "66a1b2c3d4e5f67890123457",
        "firstName": "Sam",
        "lastName": "Taylor",
        "email": "sam.taylor@example.com",
        "phone": "01012345678"
      },
      "room": {
        "id": "66a1b2c3d4e5f67890123458",
        "roomNumber": 103,
        "price": 150,
        "isAvailable": true
      },
      "checkInDate": "2027-01-15T00:00:00.000Z",
      "checkOutDate": "2027-01-18T00:00:00.000Z",
      "guestsCount": 2,
      "pricePerNight": 150,
      "totalPrice": 450,
      "status": "confirmed",
      "paymentStatus": "unpaid",
      "source": "online",
      "createdAt": "2026-12-09T00:37:49.766Z",
      "updatedAt": "2026-12-09T00:37:49.766Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

### Known error handling

| HTTP status | Error code | Current cases |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Invalid `page`/`limit` values and unsupported sort fields. These are raised outside Joi validation and include field details. |
| `400` | `BAD_REQUEST` | Past check-in, excess room capacity, or missing/blank User names for online Guest creation. |
| `401` | `UNAUTHORIZED` | Missing or invalid JWT. |
| `403` | `FORBIDDEN` | An authenticated non-admin calls an Admin-only route (reception booking, admin listing, or booking status update), or a regular user attempts to cancel a booking that does not belong to them. |
| `404` | `NOT_FOUND` | The requested Booking, Room, or authenticated User does not exist, or a well-formed reception Guest ID has no matching Guest. |
| `409` | `CONFLICT` | An invalid booking status transition is requested, a concurrent booking status change prevents the conditional update from succeeding, the Room is unavailable, the versioned Room update matches no document, or a non-cancelled Booking overlaps. |
| `409` | `INVALID_BOOKING_STATUS` | An already cancelled or checked-out booking is requested to be cancelled. |
| `500` | `INTERNAL_SERVER_ERROR` or underlying error code | Joi schema failures currently become `INTERNAL_SERVER_ERROR` because of the shared validation-error caveat. Other unhandled errors may use their underlying `code` or `errorCode` when present. Malformed reception Room IDs fail Joi validation before Mongoose lookup and therefore follow the same generic 500 validation-error path. |

Errors use:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Error message",
    "details": []
  }
}
```

The shared error handler returns a generic message for errors without an application status/value and maps MongoDB duplicate-key errors to `DUPLICATE_KEY`.

## 8. Implementation boundaries and caveats

- Online and reception booking creation are implemented.
- Admin booking listing with filtering, sorting, and pagination is implemented.
- The authenticated user's booking history endpoint is implemented.
- Booking detail retrieval (`GET /api/v1/bookings/:id`) is not implemented.
- Booking status updates and cancellation are implemented with explicit lifecycle transition rules and authorization checks.
- Date filtering is not implemented for the Admin booking listing endpoint.
- A valid-format Room or Guest ObjectId that does not exist can still return an empty result from the Admin listing endpoint; the listing service does not perform a separate existence check.
- Online and reception booking validate `room` as a 24-character hexadecimal ObjectId string before lookup. Malformed values fail Joi validation and currently return generic `500 INTERNAL_SERVER_ERROR` because of the shared validation-error caveat; valid-format IDs that do not match a Room return `404 NOT_FOUND`.
- `bookingVersion` provides a per-Room conditional write inside the transaction; no separate interval-exclusion index or application retry loop is implemented.
- The service calculates the current `Africa/Cairo` date when it checks each booking, so a running process does not retain yesterday's date after midnight.
- MongoDB transaction support depends on the database deployment; there is no non-transaction fallback.
- The schema declares indexes, but their existence in a particular database is not verified by this document.