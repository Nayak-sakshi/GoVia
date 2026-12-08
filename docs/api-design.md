# API design

All routes below use the `/api/v1` prefix. Protected routes require a JWT bearer token. Requests with a body use JSON.

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /health` | Public | Check PostgreSQL readiness. |
| `POST /auth/register` | Public | Create an account with `email`, `password`, `name`, and `role` set to `RIDER` or `DRIVER`. |
| `POST /auth/login` | Public | Exchange `email` and `password` for an access token. |
| `GET /users/me` | Signed in | View your account. |
| `PATCH /users/me` | Signed in | Update your display `name`. |
| `GET /users` | Admin | List accounts. |
| `GET /riders/me` | Rider | View your rider profile. |
| `PATCH /riders/me` | Rider | Set your international `phone` or clear it with `null`. |
| `GET /drivers/me` | Driver | View your driver profile and vehicle. |
| `PATCH /drivers/me/availability` | Driver | Set `available` to a boolean. Going available requires a vehicle. |
| `GET /drivers/available` | Admin | List drivers accepting assignments who have a vehicle and no active ride. |
| `PATCH /drivers/me/location` | Driver | Send numeric `latitude` and `longitude`. Returns the database receipt time in `reportedAt`. |
| `GET /drivers/nearby` | Admin | Supply pickup `latitude` and `longitude`. Optional `radiusMeters` defaults to 5000 (1–50000) and `limit` defaults to 20 (1–100). Returns `data.items` with driver IDs and straight-line distances in meters, nearest first. Reports expire from search after two minutes. |
| `GET /vehicles/me` | Driver | View your vehicle. |
| `PUT /vehicles/me` | Driver | Create or replace your vehicle using `plate`, `make`, `model`, and `color`. |
| `POST /rides` | Rider | Book a ride with pickup and drop-off details and an `Idempotency-Key` header. |
| `POST /pricing/estimate` | Rider | Preview the distance, base fare, distance charge, and total for the supplied booking body. |
| `GET /rides` | Signed in | List visible rides. Filter by `status` when needed. |
| `GET /rides/{id}` | Ride owner, assigned driver, admin | Read a ride. |
| `POST /rides/{id}/assign` | Admin | Assign a requested ride to the supplied `driverId`. |
| `POST /rides/{id}/start` | Assigned driver | Start an assigned ride. |
| `POST /rides/{id}/complete` | Assigned driver | Complete an in-progress ride. |
| `POST /rides/{id}/cancel` | Ride owner, admin | Cancel a requested or assigned ride. |

List routes accept `page` and `limit`, which default to 1 and 20. The maximum limit is 100. List responses include `items`, `page`, and `limit` in `data`. Riders see their own rides, drivers see rides assigned to them, and admins see all rides. A ride outside the caller's visibility returns `404`.

## Booking body

Riders can send the same body to `POST /api/v1/pricing/estimate` before booking. The demo tariff is ₹30 plus ₹12 per kilometer of straight-line pickup-to-dropoff distance. PostGIS calculates the WGS84 spheroidal distance and rounds it to whole meters. The distance charge rounds to the nearest paise. For example, 1,113 meters costs 4,336 paise (₹43.36), including the base fare. The response is a preview and creates no ride or payment.

A new booking attempts assignment within 5 km of pickup using driver reports from the past two minutes. A match returns `ASSIGNED` with the driver's ID. When no eligible driver can be claimed, the booking returns `REQUESTED` for manual dispatch. Both outcomes return HTTP 201. Replaying the booking key reads the existing ride.

```json
{
  "pickup": { "address": "Pune Railway Station", "latitude": 18.5288, "longitude": 73.8744 },
  "dropoff": { "address": "University", "latitude": 18.55, "longitude": 73.82 }
}
```

Send a UUID v4 in the `Idempotency-Key` header. Reuse it with the same details to get the same ride and its current state, with status `201`. A different payload with the same key returns `409`. The API permits one active ride per rider and one active assignment per driver. Retries of assignment to the same driver or a lifecycle action return the current ride while it remains in the action's resulting state.

Bookings accept an optional `expectedTotalPaise` alongside pickup and drop-off. Send the total from the estimate to require that price. A mismatch returns HTTP 409 with `FARE_CHANGED` and leaves the key available for another attempt. Omitting the field accepts the current server-calculated fare. The returned `fare` contains the full estimate breakdown saved with the booking. Ride details, lists, retries, and lifecycle responses return that stored amount. Rides booked before fare capture return `fare: null`.

## Retrying ride transitions

For `assign`, `start`, `complete`, and `cancel`, send an optional UUID v4 in `Idempotency-Key`. A successful request records its result for that actor and ride. Repeat it with the same key to receive the original status and timestamp, even after a later transition. Use `GET /rides/{id}` for the current state. Reusing a successful key for another action on that ride returns HTTP 409 with `IDEMPOTENCY_KEY_REUSED`. For assignment, the key also identifies the requested driver. Using another driver ID with the same successful key returns the same conflict. Failed actions leave the key available for retry.

## Rider notifications

`GET /api/v1/riders/me/notifications` requires a rider bearer token. The paginated `data.items` list contains `eventId` (decimal string), `rideId`, `status`, and `occurredAt`. Items appear after the worker processes the event and are ordered by event time, newest first. For example, an `ASSIGNED` item tells the rider that a driver has been assigned.

## Live ride tracking

Connect a Socket.IO 4 client to the `/ride-tracking` namespace on the API host with `auth: { token, rideId }`. Use the rider's JWT and the ID of their assigned or in-progress ride. Listen for `driver.location`. Each new driver report delivers the standard response envelope with `rideId`, `latitude`, `longitude`, and `reportedAt` in `data`. Use `reportedAt` to order updates. Failed subscriptions emit `connect_error`. On token expiry, reconnect with a fresh token. The stream delivers new reports while connected and runs on a single API instance.

## Response envelope

```json
{
  "status": true,
  "statuscode": 200,
  "message": "Service is healthy",
  "data": { "database": "up" }
}
```

```json
{
  "status": false,
  "statuscode": 409,
  "message": "Ride cannot make that transition from its current status",
  "data": { "code": "INVALID_RIDE_TRANSITION" }
}
```

`statuscode` matches the HTTP status code. Validation errors also include field paths in `data.details`. Unexpected errors return a generic `500` message. A database outage makes readiness return `503` with `DATABASE_UNAVAILABLE`.
