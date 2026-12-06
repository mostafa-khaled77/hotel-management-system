# Booking Module

The current Booking API exposes two creation operations:
`POST /api/v1/bookings/online` and `POST /api/v1/bookings/reception`. Online
booking requires a valid JWT and creates a booking for the authenticated user.
Reception booking requires an admin JWT and accepts either an existing Guest ID
or new Guest details. Booking lookup/listing, status, and cancellation
endpoints are not currently exposed.

See the [implemented Booking contract](./booking-contract.md) for the exact
request, validation, transaction, concurrency, date, pricing, response, and
error behavior.

Both flows associate a `Room` and a `Guest` for a date range. They check the
room's operational `isAvailable` flag and overlapping non-cancelled bookings.
Online Guest profiles are resolved or created from the authenticated User;
reception bookings reuse a Guest ID or create a Guest from the submitted
details. Booking and inline Guest creation run in the same transaction.
