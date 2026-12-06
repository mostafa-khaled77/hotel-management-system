# Booking Contract — Implemented Behavior

This document describes the Booking behavior currently implemented in the
repository. It is not a proposal for endpoints or behavior that do not yet
exist.

## Scope and endpoint

The app mounts `src/routes/booking.js` at `/api/v1/bookings`. The active booking
creation routes are:

| Method | Path | Access | Success |
| --- | --- | --- | --- |
| `POST` | `/api/v1/bookings/online` | Any caller with a valid JWT | `201 Created` |
| `POST` | `/api/v1/bookings/reception` | Admin only | `201 Created` |

Authentication uses `verifyToken`. It accepts a Bearer token in the
`Authorization` header or the `token` cookie when the Authorization header is
absent. The online route does not restrict the caller to a particular role.
The controller obtains the User ID from `req.user.id`; the client does not
choose the Guest or User association. The reception route uses
`verifyTokenAndAdmin`.

No query or path parameters are used. There are no Booking list, detail,
status-update, or cancellation endpoints.

## Request and validation

Example request:

```http
POST /api/v1/bookings/online
Authorization: Bearer <JWT>
Content-Type: application/json
```

```json
{
  "room": "66a1b2c3d4e5f67890123456",
  "checkInDate": "2027-01-15",
  "checkOutDate": "2027-01-18",
  "guestsCount": 1,
  "notes": "Late arrival"
}
```

The Joi online-booking schema accepts only these fields:

| Field | Rule |
| --- | --- |
| `room` | Required 24-character hexadecimal ObjectId string. |
| `checkInDate` | Required exact `YYYY-MM-DD` string; must be a real calendar date. |
| `checkOutDate` | Required exact `YYYY-MM-DD` string; must be later than check-in. |
| `guestsCount` | Required integer, minimum `1`. |
| `notes` | Optional trimmed string; an empty string is allowed. |

Unknown fields are rejected by Joi. The client cannot set `guest`, `source`,
`status`, `paymentStatus`, `pricePerNight`, or `totalPrice`.

Both date strings are parsed as UTC midnight after a calendar-date round trip
check. The service rejects a check-in date earlier than the current
`Africa/Cairo` calendar date with `400 BAD_REQUEST`. The date utility computes
the current Cairo date each time the service checks a booking.

Joi validates the `room` value's hexadecimal format and length. A valid
ObjectId that does not match a Room returns `404 NOT_FOUND`.

## Reception booking

`POST /api/v1/bookings/reception` requires an admin JWT. It creates a
walk-in/reception booking and accepts a Guest ID or new Guest details:

```http
POST /api/v1/bookings/reception
Authorization: Bearer <admin JWT>
Content-Type: application/json
```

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

`guest` is required and can be either a string Guest ID or an object containing
new Guest details. For an object, `firstName` and `lastName` are required and
at least one of the `email` or `phone` fields must be supplied. A supplied
phone must match the Guest create rule `01[0125]` followed by eight digits.
When `guest` is a string, the service validates it as a MongoDB ObjectId and
requires the referenced Guest to exist.

The other accepted fields are `room` (required string), `checkInDate` and
`checkOutDate` (the same exact date rules as online booking), `guestsCount`
(required integer, minimum `1`), and optional trimmed `notes`. Unknown fields
are rejected. Unlike the online route, the reception schema does not validate
the `room` string's ObjectId format before Mongoose looks it up. An empty
`notes` string is not accepted.

An inline Guest object is created in the same transaction as the Booking; a
Guest ID reuses an existing record. The resulting Booking uses source
`reception`. Guest ID or details, source, status, payment status, and prices
cannot otherwise be supplied as Booking fields by the client.

Reception-specific outcomes include `400 BAD_REQUEST` for a malformed Guest
ID, `404 NOT_FOUND` when the Guest ID does not exist, and `409 DUPLICATE_KEY`
if creating the inline Guest conflicts with a unique value.

## Online booking flow

The implemented flow is:

1. `verifyToken` verifies the JWT and sets `req.user`; the controller passes
   `req.user.id` and the request body to the booking service.
2. The service validates the body and rejects past check-in dates before
   opening a session.
3. It computes the number of nights from the UTC-midnight date values.
4. It starts a Mongoose session and runs the database work inside
   `session.withTransaction()`.
5. It loads the Room in the session and explicitly selects
   `bookingVersion`, which is otherwise excluded by the Room schema.
6. It rejects a missing Room, `isAvailable: false`, or guest count above
   capacity.
7. It conditionally increments `bookingVersion`, using the value read in step
   5 as part of the update filter.
8. It checks for a date-overlapping Booking in the same session.
9. It resolves the authenticated User's Guest profile in the same session.
10. It creates the Booking in the same session. Successful completion commits
    the transaction; an error aborts it. The session is ended in a `finally`
    block.

The User-to-Guest resolver first searches for a Guest whose `user` equals the
authenticated User ID and reuses that Guest without refreshing its details. If
none exists, it loads the User's `firstName`, `lastName`, `email`, and `phone`.
A missing User produces `404 NOT_FOUND`. The User schema has no first- or
last-name defaults, so missing or blank names fail the resolver's
`400 BAD_REQUEST` check until the profile is completed. Otherwise, the resolver
creates a linked Guest using the names and email, and the User phone or an empty
string. The Guest create and lookup use the booking session.

The Guest schema declares a partial unique index for `user` and a unique sparse
index for `email`. The `user` index applies only to ObjectId values, so multiple
unlinked Guests whose `user` is `null` are not in conflict with that index.
Duplicate-key errors during Guest creation propagate as `409 DUPLICATE_KEY`;
the booking service does not recover by reloading a Guest after such an error.
Whether those indexes exist in a particular database is not verified here.

## Room availability and concurrent requests

The Room schema declares `bookingVersion` as a Number with default `0` and
`select: false`. Both booking flows explicitly select it and perform this
compare-and-increment update in the transaction:

```js
const versionCondition =
  room.bookingVersion === 0 ? { $in: [0, null] } : room.bookingVersion;
const versionFilter = {
  _id: room._id,
  bookingVersion: versionCondition,
  isAvailable: true
};
```

When the loaded version is `0`, the filter matches a stored `0` or a missing or
null version; otherwise, it matches the exact loaded version. The service
passes `versionFilter` to `findOneAndUpdate`, which increments
`bookingVersion`. If it returns no Room, the service throws
`409 CONFLICT` with the message “Room availability has changed. Please try
again.” The version is updated transactionally, so a later error in the same
transaction does not commit that increment.

The version is per Room: requests targeting the same Room contend on its
versioned document; different Rooms do not share this version check and can
run concurrently unless they contend on another shared resource. For example,
simultaneous first bookings by the same User can contend on the unique Guest
association. The service has no custom retry loop or retry count. Transaction
retries and uncertain commit retries are delegated to the MongoDB driver's
`withTransaction()` implementation. Application-level conflicts such as the
explicit version-update error or an overlap error are thrown as `AppError`s
and are not retried by application code.

MongoDB transactions require a transaction-capable deployment, such as a
replica set or `mongos`. The connection code does not configure a transaction
fallback. If an existing Room document lacks a stored `bookingVersion`, the
zero-version filter accepts that missing value and increments it on a
successful booking. Rooms inserted through the current Mongoose seeder receive
the schema default unless defaults are bypassed.

## Overlap, dates, and capacity

The service rejects a room marked unavailable before checking existing
Bookings. It then searches for a Booking with the same Room and a status other
than `cancelled`, using:

```js
{
  room: roomId,
  status: { $ne: "cancelled" },
  checkInDate: { $lt: requestedCheckOutDate },
  checkOutDate: { $gt: requestedCheckInDate }
}
```

This is half-open interval overlap behavior: adjacent stays are allowed when
one booking checks out on the date another checks in. Every status other than
`cancelled` participates in the query, including `confirmed`, `checked-in`,
and `checked-out`. The application currently creates new bookings as
`confirmed`; no active endpoint changes a Booking's status.

`room.isAvailable` is checked but is not changed by booking creation. The
version increment does not mark the Room unavailable. Date-specific occupancy
is checked from existing Booking records.

`guestsCount` must be a positive integer in Joi and cannot exceed
`room.capacity`; excess capacity currently returns `400 BAD_REQUEST`, not
`422`.

The service computes:

```text
nights = (checkOutDate - checkInDate) / 86,400,000
totalPrice = nights * room.price
```

Since both accepted date values are UTC midnight and check-out must be later,
the current calculation yields a positive whole number of nights. Check-in
validation compares the requested date string with the date in `Africa/Cairo`;
the stored dates and overlap comparisons are JavaScript `Date` values parsed
from UTC-midnight strings.

## Booking fields, pricing, and payment

The Mongoose Booking schema contains:

| Field | Behavior |
| --- | --- |
| `guest` | Required ObjectId reference to Guest. Set by the server. |
| `room` | Required ObjectId reference to Room. Set from the validated request. |
| `checkInDate`, `checkOutDate` | Required Dates; schema also requires check-out later than check-in. |
| `guestsCount` | Required integer, minimum `1`. |
| `pricePerNight` | Required, non-negative snapshot of the Room's current `price`. |
| `totalPrice` | Required, non-negative server calculation: nights times `pricePerNight`. |
| `status` | Enum `confirmed`, `checked-in`, `checked-out`, `cancelled`; defaults to `confirmed`. |
| `paymentStatus` | Enum `unpaid`, `paid`, `refunded`; defaults to `unpaid`. |
| `source` | Required enum `online` or `reception`; set from the route used. |
| `notes` | Optional trimmed string. |

The schema also enables Mongoose `createdAt` and `updatedAt` timestamps.

The client cannot submit or override the Booking's source, status, payment
status, or prices. The Guest is selected by the online flow or supplied as a
Guest ID/new Guest details to the reception flow. No payment processor or
payment/status management endpoint is implemented. New bookings retain the
schema defaults `confirmed` and `unpaid`.

The schema declares these non-unique indexes:

```js
{ room: 1, checkInDate: 1, checkOutDate: 1 }
{ room: 1, status: 1, checkInDate: 1, checkOutDate: 1 }
{ guest: 1, createdAt: -1 }
{ status: 1, checkInDate: 1 }
```

These are schema declarations; this documentation does not verify whether the
indexes have been created in a particular MongoDB database.

## Responses and errors

On success, the controller returns `201 Created` through the standard
`{ "data": ... }` response envelope. The Booking JSON transform exposes `id`
and removes `_id` and `__v`. Neither Room nor Guest is populated, so `room` and
`guest` are returned as IDs.

The current response includes the created Booking's IDs, dates, guest count,
price snapshot, total, status, payment status, source, timestamps, and `notes`
when present. Example:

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

Known error handling:

| HTTP status | Error code | Current cases |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Joi body/date validation errors; response includes Joi field details. |
| `400` | `BAD_REQUEST` | Past check-in, excess room capacity, missing/blank User names for online Guest creation, or malformed reception Guest ID. |
| `401` | `UNAUTHORIZED` | Missing or invalid JWT. |
| `403` | `FORBIDDEN` | Authenticated non-admin calls the reception route. |
| `404` | `NOT_FOUND` | Room or authenticated User does not exist, or the reception Guest ID has no matching Guest. |
| `409` | `CONFLICT` | Room is unavailable, the versioned Room update matches no document, or a non-cancelled Booking overlaps. |
| `409` | `DUPLICATE_KEY` | MongoDB duplicate-key error, such as a conflicting Guest unique value. |
| `500` | Generic/underlying error code | Unhandled cast, validation, transaction, or database errors. These are not mapped to booking-specific codes. |

Errors use `{ "error": { "code": ..., "message": ..., "details": [...] } }`.
The shared error handler returns a generic message for errors without an
application status/value, and maps MongoDB duplicate-key errors to
`DUPLICATE_KEY`.

## Implementation boundaries and caveats

- Online and reception booking creation are active. Reception booking requires
  an admin and supports an existing Guest ID or inline Guest details.
- There are no Booking list, detail, owner-history, status, or cancellation
  endpoints.
- `bookingVersion` provides a per-Room conditional write inside the
  transaction; no separate interval-exclusion index or application retry loop
  is implemented.
- The service calculates the current `Africa/Cairo` date when it checks each
  booking, so a running process does not retain yesterday's date after
  midnight.
- Online booking validates `room` as a 24-character hexadecimal string before
  lookup; reception booking only requires a string, so a malformed value can
  surface as a generic Mongoose cast error.
