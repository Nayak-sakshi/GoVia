# Architecture and data design

The NestJS API runs as a modular monolith. Controllers validate inputs and delegate to services. Services own business rules and use repositories for persistence. Database providers share one Prisma client per application instance. Health probes that client directly because readiness only checks connectivity. The shared exception filter and response interceptor enforce the HTTP envelope.

| Area | Decision |
| --- | --- |
| Database | PostgreSQL 17 with ordered Prisma migrations. Use `db:deploy` to apply checked-in migrations and `db:migrate` when creating a new migration locally. |
| Identity | Normalize email at the API boundary, enforce uniqueness in PostgreSQL, and hash passwords using salted scrypt. JWT contains the account identifier and expires. The strategy reads the current account and role on each protected request. |
| Profiles | Rider and driver profiles each have a one-to-one relationship with an account. Create the profile in the registration write. The profile migration backfills accounts from Phase 1. |
| Vehicles | One vehicle per driver with a unique normalized plate. Availability controls whether a driver can receive a new assignment. A driver can go unavailable and finish an existing ride. |
| Ride persistence | Store pickup and drop-off addresses and coordinates, rider and optional driver references, explicit status, timestamps, and a booking key. PostgreSQL checks coordinate ranges and the driver/status relationship. |
| Ride concurrency | Keep one active ride per rider and one active assignment per driver using PostgreSQL partial unique indexes. Enforce the current state in each update predicate. Manual assignment checks driver eligibility in a serializable transaction with bounded retries for serialization conflicts. |
| Idempotency | Uniqueness on rider plus booking key resolves duplicate requests in PostgreSQL. The service compares the retried payload against the stored booking details. |
| Querying | Scope ride queries by caller role and paginate in stable order. Index the main rider, driver, and admin list access paths. |

## Ride event outbox

The PostgreSQL migration installs a trigger that appends a pending `RideOutboxEvent` on ride creation and each status change. The event captures the ride, rider, driver at that moment, status, and database timestamp. Rollback discards the event together with the ride write. A retry that replays a receipt produces no event. The outbox starts capturing changes when the migration is applied. Existing rides begin emitting events at their next transition.

Within a ride, event IDs order its transitions. Across concurrent bookings, sequence allocation can precede commit, so a publisher should scan rows with a null `publishedAt` and use the event ID for consumer deduplication. Events are independent of ride deletion.

The standalone Kafka publisher locks up to 32 pending events in a PostgreSQL transaction. Each batch includes only the oldest pending event per ride. Concurrent workers skip locked rows. Messages use the ride ID as the Kafka key. The worker marks rows published after broker acknowledgement. A crash between acknowledgement and database commit can redeliver the same event ID. Consumers must handle duplicates. Holding row locks during a bounded broker send trades database connection time for simpler recovery.

A separate Kafka consumer validates the version 1 envelope and checks that the message key matches its ride ID. It adds a BullMQ job named `ride.status.changed` with ID `ride-event-<eventId>`, then commits the next Kafka offset. If the process stops between those writes, Kafka redelivers the event and Redis reuses the retained job. Deduplication lasts for the lifetime of that job in Redis. An invalid envelope leaves its offset uncommitted for investigation. The notification worker persists the event ID, ride, recipient, status, and event time in PostgreSQL before BullMQ marks the job complete. The event ID is the notification primary key, so reprocessing a job after a crash preserves a single inbox item.

## Nearby-driver search

Driver reports upsert one WGS84 geography point per driver. PostgreSQL records receipt time. A GiST index supports the radius filter with `ST_DWithin`. The query checks vehicle registration, availability, active assignments, and report freshness before sorting by spheroidal distance. Driver ID breaks ties. Booking uses the same query inside its creation transaction. It locks the nearest eligible driver row with `FOR UPDATE SKIP LOCKED` so competing bookings can select the next driver. The active-driver unique index also protects against concurrent manual dispatch. After three conflicting attempts, booking saves the request for manual dispatch.

## Ride transitions

| From | To | Actor |
| --- | --- | --- |
| New booking | `REQUESTED` | Rider |
| `REQUESTED` | `ASSIGNED` | Automatic matching at booking or manual admin dispatch |
| `ASSIGNED` | `IN_PROGRESS` | Assigned driver |
| `IN_PROGRESS` | `COMPLETED` | Assigned driver |
| `REQUESTED` or `ASSIGNED` | `CANCELLED` | Rider who booked the ride or admin |

`COMPLETED` and `CANCELLED` are terminal. The active-ride indexes and CHECK constraints are defined in the SQL migration. Preserve them when changing the ride table. Pagination uses a bounded offset for the MVP and can move to cursors as list volume grows.

Keyed lifecycle requests lock the visible ride row and commit the transition and its receipt in one PostgreSQL transaction. The receipt stores the mutable ride fields at success and shares the ride's lifetime. Replays combine those values with immutable booking details. The primary key scopes receipts to a ride, actor, and request key.
## Authentication throttling

The authentication guard runs before DTO validation and password hashing. PostgreSQL upserts serialize updates for each counter across API instances. The database clock determines expiry. A new window triggers bounded cleanup of expired rows via the expiry index. Inactive entries can remain until the next window starts.

Counter keys are HMACs of the action, scope and client IP or normalized email. Replicas must use the same JWT secret. Rotating that secret starts fresh counters. The API uses the direct peer IP with Express's default proxy settings. Behind a reverse proxy, requests share the proxy's IP budget. Only enable forwarded client addresses after configuring trusted proxy addresses for the deployment.
