# Guest API Contract

This document describes the implemented Guest routes and validation. Responses
follow the shared conventions in [`api.md`](./api.md).

## Endpoint index

- [List guests](#list-guests) — `GET /api/v1/guests`
- [Create a guest](#create-a-guest) — `POST /api/v1/guests`
- [Get a guest](#get-a-guest) — `GET /api/v1/guests/:id`
- [Update a guest](#update-a-guest) — `PATCH /api/v1/guests/:id`
- [Delete a guest](#delete-a-guest) — `DELETE /api/v1/guests/:id`

## Base URL

`/api/v1/guests`

## Access

All Guest endpoints require a valid admin JWT. Send it as
`Authorization: Bearer <token>` or in the `token` cookie. Authenticated
non-admin users are forbidden.

## Guest object

Example response object:

```json
{
  "id": "66a1b2c3d4e5f67890123456",
  "user": null,
  "firstName": "Sam",
  "lastName": "Taylor",
  "email": "sam.taylor@example.com",
  "phone": "01012345678",
  "createdAt": "2026-10-11T10:00:00.000Z",
  "updatedAt": "2026-10-11T10:00:00.000Z"
}
```

`id` is the MongoDB document ID serialized in place of `_id`. `user` is a
nullable reference to a linked User; Guests created through the admin Guest
endpoint or inline reception details have no linked User. `createdAt` and
`updatedAt` are set by Mongoose timestamps. Clients must not send `id`, `user`,
`_id`, or timestamp fields in create or update bodies.

| Field | Implemented rules |
| --- | --- |
| `firstName` | Required non-empty string; trim surrounding whitespace. |
| `lastName` | Required non-empty string; trim surrounding whitespace. |
| `email` | Optional valid email; trimmed by Joi and lowercased by the Mongoose schema. Unique and sparse in MongoDB. |
| `phone` | Optional trimmed string. On create, a non-empty value must match `01[0125]` followed by eight digits; create also permits `''` and `null`. The update Joi rule does not apply the phone-number pattern. |
| `user` | Nullable User ObjectId reference; set by online booking, not accepted in Guest create/update request bodies. A partial unique index is declared for non-null ObjectId values. |

Creation requires at least one of the `email` or `phone` keys. The validator
checks that one key is present; it also allows an empty or null `phone`.

The unique email constraint is enforced by MongoDB when the index exists. A
duplicate email returns `409 Conflict`. Phone is not unique.

## Endpoints

### List guests

`GET /api/v1/guests`

Optional query parameters:

| Parameter | Rules |
| --- | --- |
| `search` | Case-insensitive regular-expression match on first name, last name, email, or phone. Regex metacharacters are not escaped. |
| `page` | 1-based page number; defaults to `1`. |
| `limit` | Results per page; defaults to `20`, maximum `100`. |
| `sort` | `firstName`, `lastName`, or `createdAt`; prefix with `-` for descending. Defaults to `lastName`, then `firstName`. |

Example request:
`GET /api/v1/guests?search=sam&page=1&limit=20&sort=lastName`

`200 OK` response:

```json
{
  "data": [
    {
      "id": "66a1b2c3d4e5f67890123456",
      "user": null,
      "firstName": "Sam",
      "lastName": "Taylor",
      "email": "sam.taylor@example.com",
      "phone": "01012345678",
      "createdAt": "2026-10-11T10:00:00.000Z",
      "updatedAt": "2026-10-11T10:00:00.000Z"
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

Invalid pagination parameters or sort fields return `400 Bad Request`.

### Create a guest

`POST /api/v1/guests`

Request body:

```json
{
  "firstName": "Sam",
  "lastName": "Taylor",
  "email": "sam.taylor@example.com",
  "phone": "01012345678"
}
```

`firstName` and `lastName` are required. At least one of the `email` or `phone`
keys must be present; both may be provided. If `phone` is a non-empty string,
it must match the Egyptian phone pattern above.

`201 Created` response:

```json
{
  "data": {
    "id": "66a1b2c3d4e5f67890123456",
    "user": null,
    "firstName": "Sam",
    "lastName": "Taylor",
    "email": "sam.taylor@example.com",
    "phone": "01012345678",
    "createdAt": "2026-10-11T10:00:00.000Z",
    "updatedAt": "2026-10-11T10:00:00.000Z"
  }
}
```

- `400 Bad Request`: invalid fields or no contact method was provided.
- `409 Conflict`: another guest already uses the normalized email address.

### Get a guest

`GET /api/v1/guests/:id`

`:id` is the MongoDB document ID.

`200 OK` response:

```json
{
  "data": {
    "id": "66a1b2c3d4e5f67890123456",
    "user": null,
    "firstName": "Sam",
    "lastName": "Taylor",
    "email": "sam.taylor@example.com",
    "phone": "01012345678",
    "createdAt": "2026-10-11T10:00:00.000Z",
    "updatedAt": "2026-10-11T10:00:00.000Z"
  }
}
```

- `400 Bad Request`: `:id` is not a valid MongoDB ObjectId.
- `404 Not Found`: no guest exists with that ID.

### Update a guest

`PATCH /api/v1/guests/:id`

The request body is a partial guest object; omitted fields remain unchanged.
Only `firstName`, `lastName`, `email`, and `phone` may be updated, and at least
one field must be provided. The update validator does not apply the create
phone-number pattern or enforce a combined email/phone contact requirement.

Request body:

```json
{
  "phone": "01012345679"
}
```

`200 OK` returns the updated guest in the shared `data` envelope.

- `400 Bad Request`: invalid ID or field values, or an empty body.
- `404 Not Found`: no guest exists with that ID.
- `409 Conflict`: the updated email is already assigned to another guest.

### Delete a guest

`DELETE /api/v1/guests/:id`

- `204 No Content`: guest deleted successfully; response has no body.
- `400 Bad Request`: `:id` is not a valid MongoDB ObjectId.
- `404 Not Found`: no guest exists with that ID.

The current delete service does not check for associated bookings before
deleting a Guest.

## Error response

Use the shared error envelope from [`api.md`](./api.md). Invalid input uses `VALIDATION_ERROR`, missing guests use `NOT_FOUND`, and
duplicate email errors use `DUPLICATE_KEY`.

## Data handling

Guest email addresses and phone numbers are personal data. Guest endpoints
require an admin JWT. Avoid logging request bodies or contact details, and do
not include these fields in unrelated room responses.

## Scope

This module provides Guest CRUD and paginated search. Online bookings can create
a Guest linked to the authenticated User; reception bookings can reuse a Guest
ID or create an unlinked Guest from the submitted details.
