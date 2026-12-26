# Roadmap

## Web app

- Riders can review fares, book or repeat trips, see the assigned vehicle, track the driver and read notifications. Completed trips support Razorpay test checkout, printable fare summaries and receipts for confirmed payments.
- Drivers can manage their vehicle, availability and location sharing. The dashboard shows the current assignment independently of trip history, including the next stop, fare and coordinates.
- Admins can inspect users and available drivers, assign rides and cancel eligible bookings.

Riders and drivers share an account-scoped lookup for active trips. The map supports local Pune search, coordinate entry and named pins. It previews approximate street routes and falls back to a direct line outside coverage. Pricing uses the server's straight-line distance.

## Backend phases

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | NestJS foundation, PostgreSQL, Prisma, API contract, Swagger, readiness | Implemented |
| 1 | Registration, login, role authorization, and user management | Implemented |
| 2 | Rider and driver profiles, vehicle ownership, and availability | Implemented |
| 3 | Ride booking, manual assignment, and ride lifecycle | Implemented |
| 4 | Geospatial queries and driver matching | Implemented |
| 5 | Real-time communication and location tracking | Live driver locations for assigned and in-progress rides implemented |
| 6 | Broader concurrency, locking, and idempotency workflows | Keyed retries for manual assignment, start, complete, and cancel implemented |
| 7 | Event-driven architecture with Kafka and BullMQ | Implemented. Ride events produce rider inbox notifications. |
| 8 | Pricing and payments | Fare estimates, booking fare snapshots, Razorpay Test Mode checkout, rider confirmation and signed order.paid webhook reconciliation implemented. |
| 9 | Production readiness, monitoring, testing, and deployment | In progress. API and worker containers, migrations, CI, health probes, access logs, Grafana, Prometheus alerts, Alertmanager email delivery, authentication limits, Helmet, browser origin controls and payload limits implemented. |
| 10 | Advanced distributed architecture and optional service extraction | Planned |
