# Booking Module

The Booking API exposes two creation operations:

- `POST /api/v1/bookings/online`: Requires authentication and creates a booking for the authenticated user.
- `POST /api/v1/bookings/reception`: Requires admin authentication and accepts either an existing Guest ID or new Guest details.

Booking lookup/listing, status management, and cancellation endpoints are not currently exposed.

See the [implemented Booking contract](./booking-contract.md) for the exact request, validation, transaction, concurrency, date, pricing, response, and error behavior.

The module associates a `Room` and a `Guest` for a date range. It checks both the room's operational `isAvailable` flag and overlapping non-cancelled bookings. Online Guest profiles are resolved or created from the authenticated User as part of the booking transaction. Reception bookings resolve an existing Guest or create a new Guest as part of the booking transaction.