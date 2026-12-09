# Booking Module Architectural Contract
This document defines the architecture, persistence contract, business rules, and HTTP API for the Hotel Management System booking module. It distinguishes between currently implemented behavior and planned functionality.

## 1. Overview and architecture
The Booking module connects a `Room` to the operational `Guest` who will stay there for a specified date range. A booking is the source of truth for date-specific room occupancy; a room's `isAvailable` flag alone is not sufficient to determine whether it is available for a particular stay.

Bookings enter the system through two sources:

Source | Caller and flow | Guest handling

`online` | An authenticated user submits a booking request through the website. | Resolve or create the user's `Guest` profile on demand, then associate it with the booking.

`reception` | An authenticated `Admin` creates a booking for a walk-in guest or assists a guest at reception. | The Admin provides guest details or selects an existing Guest profile.
Both entry points use the same availability, capacity, date, and pricing rules. The client chooses a room and requested stay dates; the server validates the request and creates the booking. The `source` field records which flow created the record and is assigned by the server, not trusted from the request body.

### Online guest auto-resolution
For an authenticated online request, the service calls `ensureGuestForBookingService(userId)` to resolve the Guest profile:

1. Look up the `Guest` associated with the authenticated `User`.
2. If one exists, reuse it without refreshing its details.
3. If one does not exist, load the User's `firstName`, `lastName`, `email`, and `phone`.
4. Validate that the User has non-empty first and last names.
5. Create a linked Guest using the User's details and associate it with that User.
6. Use the resulting Guest ID on the booking.
This on-demand strategy avoids creating Guest records for website visitors who never book.

The current User schema has no first- or last-name defaults. Therefore, missing or blank names cause the resolver to reject the booking with `400 BAD_REQUEST` until the profile is completed. The resolver does not derive names from `userName` or create placeholder names.

The Guest schema declares a partial unique index for `user` and a unique sparse index for `email`. The `user` index applies only to ObjectId values, allowing multiple unlinked reception Guests with `user: null`.

Duplicate-key errors during Guest creation propagate as `409 DUPLICATE_KEY`. The booking service does not recover by reloading a Guest after such an error.

### Reception and walk-in guest resolution
An Admin may provide a guest's details to create a Guest profile or select an existing Guest profile.

A profile created for a walk-in guest without an online account has `user: null`; it is not linked to an arbitrary website account.

The reception flow supports two forms of `guest`:

- A string containing the ID of an existing Guest.
- An object containing new Guest details.
For a new Guest object, `firstName` and `lastName` are required, and at least one of `email` or `phone` must be supplied. A supplied phone must match the Guest create rule `01[0125]` followed by eight digits.

The Guest creation and Booking creation occur in the same transaction.

## 2. Mongoose booking schema contract
The Booking model uses timestamps and the project's standard JSON transformation so serialized documents expose `id` and omit internal MongoDB fields.

Field | Type | Required | Constraints and behavior

`guest` | `ObjectId`, ref `Guest` | Yes | Operational guest staying in the room. Set by the server-side booking flow.

`room` | `ObjectId`, ref `Room` | Yes | Room reserved for the stay. Set from the validated request.

`checkInDate` | `Date` | Yes | Inclusive beginning of the stay.

`checkOutDate` | `Date` | Yes | Exclusive end of the stay; must be later than `checkInDate`.

`guestsCount` | `Number` | Yes | Integer, minimum `1`, and no greater than the selected room's `capacity`.

`pricePerNight` | `Number` | Yes | Non-negative snapshot of the Room's current nightly price.

`totalPrice` | `Number` | Yes | Calculated by the server as stay nights multiplied by `pricePerNight`.

`status` | `String` | No | Enum: `confirmed`, `checked-in`, `checked-out`, `cancelled`; default `confirmed`.

`paymentStatus` | `String` | No | Enum: `unpaid`, `paid`, `refunded`; default `unpaid`.

`source` | `String` | Yes | Enum: `online`, `reception`; assigned by the corresponding server-side flow.

`notes` | `String` | No | Optional trimmed booking notes.
`totalPrice` uses the Room's server-side `price` field as its `pricePerNight`. The service computes the number of nights from the normalized stay dates. Clients must not submit or override `pricePerNight`, `totalPrice`, `status`, `paymentStatus`, or `source` during booking creation.

If rates later become date-dependent, the pricing contract and persistence model must be extended rather than trusting a client-supplied price.

### Indexes
The Booking schema declares the following non-unique indexes:

```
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

The following table distinguishes active endpoints from planned functionality.

Method and path | Access | Status

`POST /api/v1/bookings/online` | Authenticated caller with a valid JWT | Implemented

`POST /api/v1/bookings/reception` | Admin only | Implemented

`GET /api/v1/bookings` | Admin only | Implemented

`GET /api/v1/bookings/my-bookings` | Authenticated user | Implemented

`GET /api/v1/bookings/:id` | Booking owner or Admin | Not implemented

`PATCH /api/v1/bookings/:id/status` | Admin only | Not implemented

`PATCH /api/v1/bookings/:id/cancel` | Booking owner or Admin | Not implemented
Authentication follows the existing middleware conventions:

- `verifyToken` accepts a valid `Authorization: Bearer <token>` header or the `token` cookie when the Authorization header is absent.
- `verifyTokenAndAdmin` restricts access to Admin users.
The online booking route uses `verifyToken`. It does not restrict the caller to a particular role. The controller obtains the User ID from `req.user.id`; the client does not choose the User or Guest association.

The reception booking route and admin booking listing use `verifyTokenAndAdmin`.

Success and error payloads follow the shared envelopes in [`api.md`](./api.md).

### Booking creation
The online request body contains booking choices, not identity or trusted financial/state fields.

Example:

```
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

Field | Rule

`room` | Required 24-character hexadecimal ObjectId string.

`checkInDate` | Required exact `YYYY-MM-DD` string; must be a real calendar date.

`checkOutDate` | Required exact `YYYY-MM-DD` string; must be a real calendar date later than check-in.

`guestsCount` | Required integer, minimum `1`.

`notes` | Optional trimmed string; an empty string is allowed.
Unknown fields are rejected by Joi. The client cannot set `guest`, `source`, `status`, `paymentStatus`, `pricePerNight`, or `totalPrice`.

Both date strings are parsed as UTC midnight after a calendar-date round-trip check. The service rejects a check-in date earlier than the current `Africa/Cairo` calendar date with `400 BAD_REQUEST`.

Joi validates the online `room` value's hexadecimal format and length. A valid ObjectId that does not match a Room returns `404 NOT_FOUND`.

The reception request body may identify an existing Guest or provide details for a new walk-in profile.

Example with a new Guest:

```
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

- `guest`: Required string Guest ID or object containing new Guest details.
- `room`: Required string.
- `checkInDate` and `checkOutDate`: The same exact date rules as online booking.
- `guestsCount`: Required integer, minimum `1`.
- `notes`: Optional trimmed string; an empty string is not accepted.
For a new Guest object, `firstName` and `lastName` are required and at least one of `email` or `phone` must be supplied. A supplied phone must match the Guest create rule `01[0125]` followed by eight digits.

When `guest` is a string, the service validates it as a MongoDB ObjectId and requires the referenced Guest to exist.

Unlike the online route, the reception schema does not validate the `room` string's ObjectId format before Mongoose looks it up. A malformed value can therefore surface as a generic Mongoose cast error.

The request must not set the booking's `source`, `status`, `paymentStatus`, `pricePerNight`, or `totalPrice`, or set a Guest's `user` reference.

The server sets the Booking source to `reception`. An inline Guest object is created in the same transaction as the Booking; a Guest ID reuses an existing record.

### List bookings
`GET /api/v1/bookings` is restricted to Admin users.

The endpoint supports pagination, filtering, and sorting.

#### Query parameters

Query parameter | Supported value

`status` | One or more comma-separated values: `confirmed`, `checked-in`, `checked-out`, or `cancelled`.

`source` | One or more comma-separated values: `online` or `reception`.

`room` | A 24-character hexadecimal Room ObjectId.

`guest` | A 24-character hexadecimal Guest ObjectId.

`page` | Positive integer; defaults to `1`.

`limit` | Positive integer; defaults to `20`; values above `100` are capped at `100`.

`sort` | One or more comma-separated supported sort fields, optionally prefixed with `-` for descending order.
Status and source filters accept comma-separated lists and compare against any listed value.

The `room` and `guest` filters accept valid 24-character hexadecimal MongoDB ObjectIds. If the supplied ID is correctly formatted but does not exist in the database, the endpoint still succeeds and returns an empty `data` array with zero pagination totals. It does not verify that the referenced Room or Guest document exists before querying bookings.

Invalid ObjectId formats return `400` with `VALIDATION_ERROR`.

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

```
GET /api/v1/bookings
Authorization: Bearer <admin-token>
```
Filter by multiple statuses:

```
GET /api/v1/bookings?status=confirmed,checked-in
Authorization: Bearer <admin-token>
```
Filter by source and guest:

```
GET /api/v1/bookings?source=online&guest=66a1b2c3d4e5f67890123457
Authorization: Bearer <admin-token>
```
Sort ascending by check-in date and paginate:

```
GET /api/v1/bookings?sort=checkInDate&page=2&limit=20
Authorization: Bearer <admin-token>
```
For descending sort, prefix the field with `-`, for example `sort=-totalPrice`.

#### Success response
Successful requests return the standard response envelope with a `data` array and a `pagination` object.

The `guest` and `room` fields are populated objects, not ObjectId strings.

Example:

```
{
  "data": [
    {
      "id": "66a1b2c3d4e5f67890123456",
      "guest": {
        "id": "66a1b2c3d4e5f67890123457",
        "firstName": "Sam",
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
The query populates Guest fields `firstName` and `phone`, and Room fields `roomNumber`, `price`, and `isAvailable`. The Booking JSON transformation exposes `id` and removes `_id` and `__v`.

When no bookings match the filters, the endpoint returns an empty list:

```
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

- Invalid status or source values return `400` with `VALIDATION_ERROR`.
- Invalid 24-character Room or Guest ObjectIds return `400` with `VALIDATION_ERROR`.
- `page` and `limit` must be positive integers; otherwise the endpoint returns `400` with `VALIDATION_ERROR`.
- Unsupported sort fields return `400` with `VALIDATION_ERROR`.
- Missing or invalid JWTs return `401` with `UNAUTHORIZED`.
- Authenticated non-admin users return `403` with `FORBIDDEN`.

### My bookings
`GET /api/v1/bookings/my-bookings` is an authenticated-user endpoint.

It returns only bookings associated with the authenticated user's Guest profile. The user cannot provide another User ID or Guest ID to broaden the result set.

If the authenticated User does not have an associated Guest profile, the endpoint returns an empty list rather than creating a Guest as a side effect.

The endpoint uses the shared response envelope. Its access is not restricted to Admin users.

### Booking detail
`GET /api/v1/bookings/:id` is planned functionality and is not currently implemented.

The intended contract is to return a booking with populated Room and Guest details. A non-admin owner should be authorized only when the booking's Guest is associated with the authenticated User.

The existing `verifyTokenAndAuthorization` middleware compares the route's `:id` directly with the authenticated User ID and is not sufficient for a Booking ID. A future implementation must use `verifyToken` plus a booking-specific ownership check, while still allowing Admin access.

### Status and cancellation
The following endpoints are planned and are not currently implemented:

- `PATCH /api/v1/bookings/:id/status`
- `PATCH /api/v1/bookings/:id/cancel`
A future status endpoint must validate legal lifecycle transitions rather than allowing arbitrary status assignment. At minimum, it should disallow transitions out of `cancelled` and allow a booking to move to `checked-in` only when:

```
today >= checkInDate && today < checkOutDate
```
All dates must be evaluated as hotel-local dates in `Africa/Cairo`.

A future cancellation endpoint must verify ownership for non-admin callers, reject cancellation when the booking is already checked in, checked out, or cancelled, and apply the configured cancellation/payment policy.

If money has already been collected and the applicable policy requires a refund, `paymentStatus` must be changed to `refunded` only after the refund succeeds. A successful refund must not be reported solely by changing the Booking record.

## 4. Core business logic and validations

### Date-range overlap prevention
Each stay is represented as a half-open interval:

`[checkInDate, checkOutDate)`

This permits a guest to check out on the same date another booking checks in.

After normalizing and validating the requested dates, the service searches for a Booking with the same Room and a status other than `cancelled`, using:

```
{
  room: roomId,
  status: { $ne: "cancelled" },
  checkInDate: { $lt: requestedCheckOutDate },
  checkOutDate: { $gt: requestedCheckInDate }
}
```
An existing Booking overlaps exactly when its check-in is before the requested check-out and its check-out is after the requested check-in.

Every status other than `cancelled` participates in the query, including `confirmed`, `checked-in`, and `checked-out`. The application currently creates new bookings as `confirmed`; no active endpoint changes a Booking's status.

The service rejects a new booking when an overlapping Booking exists.

The availability check and insert are protected against simultaneous requests for the same Room by a transaction and a per-Room conditional version update. A transaction by itself does not necessarily prevent two concurrent interval queries from both observing no conflict.

### Server-side pricing
The service loads the selected Room from the database and calculates:

```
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

```
const versionCondition =
  room.bookingVersion === 0 ? { $in: [0, null] } : room.bookingVersion;

const versionFilter = {
  _id: room._id,
  bookingVersion: versionCondition,
  isAvailable: true
};
```
When the loaded version is `0`, the filter matches a stored `0` or a missing or null version. Otherwise, it matches the exact loaded version.

The service passes `versionFilter` to `findOneAndUpdate`, which increments `bookingVersion`.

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

Field | Behavior

`guest` | Required ObjectId reference to Guest. Set by the server-side flow.

`room` | Required ObjectId reference to Room. Set from the request after validation.

`checkInDate`, `checkOutDate` | Required Dates; check-out must be later than check-in.

`guestsCount` | Required integer, minimum `1`.

`pricePerNight` | Required, non-negative snapshot of the Room's current `price`.

`totalPrice` | Required, non-negative server calculation: nights multiplied by `pricePerNight`.

`status` | Enum `confirmed`, `checked-in`, `checked-out`, `cancelled`; defaults to `confirmed`.

`paymentStatus` | Enum `unpaid`, `paid`, `refunded`; defaults to `unpaid`.

`source` | Required enum `online` or `reception`; set from the route used.

`notes` | Optional trimmed string.
The schema also enables Mongoose `createdAt` and `updatedAt` timestamps.

The client cannot submit or override the Booking's source, status, payment status, or prices.

The Guest is selected by the online flow or supplied as a Guest ID/new Guest details to the reception flow.

No payment processor or payment/status management endpoint is implemented. New bookings retain the schema defaults `confirmed` and `unpaid`.

The schema declares these non-unique indexes:

```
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

```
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

The query selects Guest fields `firstName` and `phone`, and Room fields `roomNumber`, `price`, and `isAvailable`.

Example response shape:

```
{
  "data": [
    {
      "id": "66a1b2c3d4e5f67890123456",
      "guest": {
        "id": "66a1b2c3d4e5f67890123457",
        "firstName": "Sam",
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

HTTP status | Error code | Current cases

`400` | `VALIDATION_ERROR` | Joi body/query validation errors; response includes field details where available.

`400` | `BAD_REQUEST` | Past check-in, excess room capacity, missing/blank User names for online Guest creation, or malformed reception Guest ID.

`401` | `UNAUTHORIZED` | Missing or invalid JWT.

`403` | `FORBIDDEN` | Authenticated non-admin calls the reception route or admin-only listing route.

`404` | `NOT_FOUND` | Room or authenticated User does not exist, or the reception Guest ID has no matching Guest.

`409` | `CONFLICT` | Room is unavailable, the versioned Room update matches no document, or a non-cancelled Booking overlaps.

`409` | `DUPLICATE_KEY` | MongoDB duplicate-key error, such as a conflicting Guest unique value.

`500` | Generic/underlying error code | Unhandled cast, validation, transaction, or database errors. These are not mapped to booking-specific codes.
Errors use:

```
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
- Booking detail, status update, and cancellation endpoints are not implemented.
- Date filtering is not implemented for the Admin booking listing endpoint.
- A valid-format Room or Guest ObjectId that does not exist can still return an empty result from the Admin listing endpoint; the listing service does not perform a separate existence check.
- Online booking validates `room` as a 24-character hexadecimal string before lookup; reception booking only requires a string, so a malformed value can surface as a generic Mongoose cast error.
- `bookingVersion` provides a per-Room conditional write inside the transaction; no separate interval-exclusion index or application retry loop is implemented.
- The service calculates the current `Africa/Cairo` date when it checks each booking, so a running process does not retain yesterday's date after midnight.
- MongoDB transaction support depends on the database deployment; there is no non-transaction fallback.
- The schema declares indexes, but their existence in a particular database is not verified by this document.