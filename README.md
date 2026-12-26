# GoVia ride booking

GoVia combines a React and TypeScript web client with a NestJS API, Prisma and PostgreSQL with PostGIS.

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
npm start
```

Use `/api/v1/health/live` for the API process liveness probe and `/api/v1/health` for traffic readiness. During a PostgreSQL outage, readiness returns 503 and a responsive API continues to return 200 for liveness. Swagger is at `http://localhost:3000/docs` when enabled. The OpenAPI document is at `/docs-json`. Use `npm start` to run the last compiled build.

## Web app

Open [GoVia](http://localhost:3000/) after starting the server. The API and web app share the same port. For development, run `npm run start:dev` and `npm run dev:web` in separate terminals and open the URL printed by Vite. Vite proxies API and Socket.IO requests to port 3000. Run `npm run build:web` for a client type check and production bundle.

1. Sign up as a driver, save a vehicle and go online. Allow location access on localhost or HTTPS. Keep the driver page open for updates every 15 seconds. Go offline before closing the tab.
2. Use a separate browser session as a rider. Set pickup near the driver's reported location, select a destination and review the fare. You can also book without an available driver and assign one from an existing admin account.
3. Open the assigned trip as the driver, start it and complete it. Check My trips as the rider to view payment status. Checkout requires the API's Razorpay test credentials. Inbox delivery depends on the event workers.

The driver's **Drive** screen shows vehicle setup, availability and the current assignment. While the app is visible it checks for assignments every eight seconds and refreshes when you return. A new assignment also appears above filtered history in **My trips**. Select it to open the dashboard. You can copy the pickup coordinates before starting a ride and the destination coordinates once it starts. If clipboard permission is unavailable, the button displays the coordinates for manual selection.

Availability and browser location sharing are separate. After a reload, an online driver can resume sharing with **Share location every 15s**. Use **Go offline** to stop accepting new assignments. An existing trip stays assigned until completed or canceled.

During a booking, the rider's **Ride** tab shows the current trip. Select **View ride** for the fare and eligible actions. The progress indicator follows the server's ride status. Live driver positions appear after the next location report. The browser checks every five seconds and hides the marker on disconnect or after 45 seconds without receiving a newer position. The server timestamp determines report order. The client continues checking ride status separately.

To test recovery, select **Stop sharing location** on the driver dashboard after the rider sees **Live location**. Keep both tabs open. After 45–50 seconds the rider should see **Location delayed** and the driver marker should disappear. Select **Retry**, then resume sharing from the driver dashboard. The next position should restore the marker without changing the ride stage.

Assigned and in-progress rides show the driver name, vehicle color, make, model and plate to the owning rider. Completed rides with a recorded fare offer a printable summary. After the payment API confirms payment, the printout is labeled **Receipt** and includes the test payment reference. Choose **Book this route again** on a finished or canceled trip to review both saved locations, get a fresh fare and confirm a new booking. A previous GPS location keeps its original coordinates.

Search runs locally across Pune landmarks, neighborhoods and stations. Try `Balewadi`, `बालेवाडी` or a latitude and longitude pair such as `18.53, 73.85`. Use the arrow keys and Enter to pick a result. With **Choose on map**, tap to place or move the pin, optionally name it, then confirm. Tokens are stored in session storage and expire according to the API configuration.

The solid route is an approximate preview computed in a browser worker from bundled Pune streets. Dotted segments connect pins to nearby streets. A dashed direct line appears when no suitable preview is available. The simplified street data omits one-way rules, turn restrictions and traffic. Use a navigation app for driving directions. Fare estimates and bookings continue to use straight-line distance from the API.

The search index in `web/places.json` contains deduplicated named place and transit points from the same OpenFreeMap tiles as the map below, under the same attribution and ODbL terms. Station labels identify map features and do not indicate service availability.

The central Pune map in `web/public/pune.json` uses simplified zoom 13 vector tile geometry from [OpenFreeMap](https://openfreemap.org/) and [OpenMapTiles](https://openmaptiles.org/), derived from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. Other areas and wider views use online OpenStreetMap tiles. Configure an appropriate tile service before high-volume deployment.

## Run the API in Docker

Use the local setup above to create `.env` and generate a JWT secret. Set `CONTAINER_DATABASE_URL` to the same database as `DATABASE_URL`, using `postgres:5432` inside Compose. For deployment, replace the example database credentials in both URLs and the PostgreSQL settings before initializing the volume.

```powershell
docker compose -f compose.yaml -f compose.api.yaml up --build -d --wait api
Invoke-RestMethod http://localhost:3000/api/v1/health
docker compose -f compose.yaml -f compose.api.yaml down
```

The migration container applies pending migrations before the API starts. The runtime uses production settings and binds the published port to loopback for a local reverse proxy. The API container uses port 3000 internally. Set `PORT` to change the host port.

### Run the API and workers together

Enable the `events` profile with both Compose files to start the API, publisher, consumer, notification processor and their dependencies. The containers use `kafka:29092` and `redis:6379` on the Compose network. All three workers use the API runtime build and run as separate processes.

```powershell
docker compose -f compose.yaml -f compose.api.yaml --profile events up --build -d --wait api publisher consumer processor
docker compose -f compose.yaml -f compose.api.yaml --profile events logs --tail=100 publisher consumer processor
docker compose -f compose.yaml -f compose.api.yaml --profile events down
```

On a fresh disposable stack, run `Get-Content -Raw test/container/ride-notification.mjs | docker compose -f compose.yaml -f compose.api.yaml --profile events exec -T api node --input-type=module` before shutdown. The smoke test creates a rider and booking and waits up to 60 seconds for the booking notification. Those records stay in the test database.

## Prometheus HTTP metrics

For the optional monitoring stack, set `METRICS_TOKEN` and `GRAFANA_ADMIN_PASSWORD` in `.env` to separate random secrets. Run the Node.js command in Local setup once per secret. The API requires a metrics token of at least 32 characters. Without monitoring, leave the token empty to disable collection.

```powershell
docker compose -f compose.yaml -f compose.api.yaml -f compose.monitoring.yaml --profile monitoring up --build -d --wait api prometheus grafana
```

Open [Ride API overview](http://localhost:3001/d/ride-api/ride-api-overview) and sign in as `admin` with the initial Grafana password. Grafana and Prometheus store data in named volumes. Prometheus reads the token from a Compose secret and scrapes every 15 seconds. Check [target health](http://localhost:9090/targets) if the dashboard shows Down. Allow at least two scrapes for rate panels. To stop the stack, use the same Compose files and profile with `down`.

For an existing Prometheus installation, see [the scrape configuration](monitoring/prometheus.yml). Scrape each API instance. Counters reset when an instance restarts. The following queries show requests per second, the percentage of responses with a 5xx status, and p95 latency by route over five minutes.

```promql
sum(rate(ride_api_http_requests_total[5m]))

100 * (sum(rate(ride_api_http_requests_total{status=~"5.."}[5m])) or vector(0)) / sum(rate(ride_api_http_requests_total[5m]))

histogram_quantile(0.95, sum by (le, route) (rate(ride_api_http_request_duration_seconds_bucket[5m])))
```

### API alerts

Prometheus evaluates [the API rules](monitoring/ride-api.rules.yml) every 15 seconds. Check [Alerts](http://localhost:9090/alerts) for pending and firing alerts. The monitoring startup command also starts [Alertmanager](http://localhost:9093) and the [local Mailpit inbox](http://localhost:8025). Alertmanager groups by alert name and severity, waits 15 seconds for the first email, sends group updates at one-minute intervals, repeats active alerts every four hours and emails recovery notices. The default inbox captures mail locally.

For external delivery, copy `monitoring/alertmanager.smtp.example.yml` to `.env.alertmanager.yml` in the project root. This local file is ignored by Git and excluded from the image build. Set the recipient, sender, SMTP server, username and password in the copy. Use a server supporting STARTTLS. Set `ALERTMANAGER_CONFIG=./.env.alertmanager.yml` in `.env` and rerun the monitoring startup command. Keep the credentials file readable by the Alertmanager container and restrict host access to it.

| Alert | Trigger | Duration |
| --- | --- | --- |
| RideApiScrapeDown | The API scrape fails or the target disappears. Check the API, network and metrics token. | 1 minute |
| RideApiHighErrorRate | More than 5% of responses are 5xx across the API. | 5 minutes |
| RideApiSlowRoute | A route's p95 latency exceeds 1 second. | 5 minutes |

Both warnings use a rolling five-minute window and require at least 100 requests in that window across the API for errors or on the affected route for latency. The scrape alert checks metrics reachability. Use `/api/v1/health` to check database readiness.

Run the rule tests from the repository root with Docker.

```powershell
docker run --rm --entrypoint /bin/promtool -v "${PWD}/monitoring:/rules:ro" -w /rules prom/prometheus:v3.5.0 test rules ride-api.test.yml
```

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
