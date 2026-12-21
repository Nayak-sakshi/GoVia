# Ride Booking API

Backend-only ride booking platform built with NestJS, TypeScript, Prisma, and PostgreSQL. Phases 0–3 cover the foundation, JWT authentication, account profiles, vehicles, and the ride lifecycle.

## Local setup

Phase 4 adds driver location reporting and nearby-driver search. Compose includes PostGIS. For an existing Compose database, run `docker compose up -d --wait` to switch images using the existing volume, then `npm run db:deploy`. Standalone PostgreSQL installations require the PostGIS extension files and a migration role permitted to enable the extension.

Install Node.js 24.15 or newer on the Node.js 24 line, npm, and Docker with Compose. Run these commands from the project root in PowerShell.

```powershell
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Put the generated secret in `JWT_SECRET` in `.env`. If you change the database user, password, name, or port, update `DATABASE_URL` to match. Percent-encode special characters in the URL credentials.

```powershell
docker compose config --quiet
docker compose up -d --wait
npm ci
npm run prisma:validate
npm run db:deploy
npm run build
npm run start:dev
```

Use `/api/v1/health/live` for the API process liveness probe and `/api/v1/health` for traffic readiness. During a PostgreSQL outage, readiness returns 503 and a responsive API continues to return 200 for liveness. Swagger is at `http://localhost:3000/docs` when enabled. The OpenAPI document is at `/docs-json`. Use `npm start` to run the last compiled build.

## Create an admin

Public registration accepts `RIDER` and `DRIVER`. Create each admin explicitly from a trusted shell with access to the target project's database.

```powershell
$env:ADMIN_EMAIL = 'ops@example.com'
$env:ADMIN_NAME = 'Operations'
$env:ADMIN_PASSWORD = Read-Host 'Admin password' -MaskInput
npm run admin:create
Remove-Item Env:ADMIN_PASSWORD
```

Use PowerShell 7 for masked input. Then log in through `POST /api/v1/auth/login` and pass the token in the `Authorization: Bearer <token>` header. Swagger's Authorize button sets the header for protected routes.

## Try the booking flow

1. Register and log in as a rider and driver. Log in as the admin you created.
2. As the driver, save a vehicle with `PUT /api/v1/vehicles/me`, send `{"available":true}` to `PATCH /api/v1/drivers/me/availability`, and report coordinates near the pickup with `PATCH /api/v1/drivers/me/location`.
3. As the rider, send pickup and drop-off details to `POST /api/v1/rides` with a new UUID v4 in the `Idempotency-Key` header. Use the same key when retrying that booking.
4. Check the booking response for `ASSIGNED` and a `driverId`. For a `REQUESTED` ride, an admin can use `POST /api/v1/rides/{id}/assign` with a `driverId` body field.
5. As the assigned driver, call `POST /api/v1/rides/{id}/start`, then `POST /api/v1/rides/{id}/complete`. Use `GET /api/v1/rides/{id}` to see the current state.

See [API routes and examples](docs/api-design.md) and [architecture and data design](docs/architecture.md).

## Ride event publisher

Start the local broker with `docker compose --profile events up -d kafka`. After applying the database migrations, run `npm run build` and `npm run events:publish` in a separate terminal. The worker reads `DATABASE_URL`, `KAFKA_BROKERS`, and `KAFKA_RIDE_TOPIC`. The local defaults publish to `ride-events.v1` at `127.0.0.1:9092`. The Compose broker uses a single node and plaintext loopback access for development.

To inspect messages locally, run `docker compose exec kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server kafka:29092 --topic ride-events.v1 --from-beginning --property print.key=true`. Consumers should deduplicate by the string `eventId`. For the broker integration test, set `TEST_DATABASE_URL` to a dedicated migrated disposable database with an empty pending outbox, stop any competing publisher on that database, and run `npm run test:kafka`.

## Ride event queue

For the Kafka-to-BullMQ consumer, start both services with `docker compose --profile events up -d kafka redis`. Run `npm run build`, then `npm run events:enqueue` alongside the publisher. Each valid ride event creates a waiting job in the `ride-events` queue. Run `npm run test:queue` with Kafka and Redis running to exercise the handoff.

Run `npm run events:process` in a third terminal to persist ride-status notifications. The worker needs the same database as the API and the same Redis queue as the consumer. Newly queued jobs retry transient failures up to five total attempts with exponential backoff. Failed jobs remain available for inspection. Run `npm run test:processor` with `TEST_DATABASE_URL` pointing to a migrated disposable database and Redis running.

## Tests

The **Build and test API** GitHub Actions job runs on pushes and pull requests. It installs the locked dependencies, validates the Prisma schema, applies migrations to an empty PostGIS database, builds the API, and runs the unit and HTTP integration suites. Payment tests use local fixtures. The job then starts Kafka and Redis with Compose, waits for both services to respond, and runs the publisher, queue consumer and notification processor tests sequentially against the same build.

```powershell
npm test
```

Create a separate database for the PostgreSQL integration suite. These commands use the example Compose username and port. Run `createdb` once per Compose volume.

```powershell
docker compose exec -T postgres createdb -U rides rides_test
$env:TEST_DATABASE_URL = 'postgresql://rides:rides_local_only@127.0.0.1:5432/rides_test?schema=public'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
npm run db:deploy
Remove-Item Env:DATABASE_URL
npm run test:integration
Remove-Item Env:TEST_DATABASE_URL
```

For a readiness recovery check, run the app and stop PostgreSQL with `docker compose stop postgres`. Verify that `/api/v1/health` returns `503`. Run `docker compose up -d --wait` and check that it returns `200` again.
