CREATE TYPE "RideStatus" AS ENUM ('REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

CREATE TABLE "Ride" (
    "id" UUID NOT NULL,
    "riderId" UUID NOT NULL,
    "driverId" UUID,
    "requestKey" UUID NOT NULL,
    "status" "RideStatus" NOT NULL DEFAULT 'REQUESTED',
    "pickupAddress" VARCHAR(200) NOT NULL,
    "pickupLatitude" DOUBLE PRECISION NOT NULL,
    "pickupLongitude" DOUBLE PRECISION NOT NULL,
    "dropoffAddress" VARCHAR(200) NOT NULL,
    "dropoffLatitude" DOUBLE PRECISION NOT NULL,
    "dropoffLongitude" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Ride_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Ride_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "RiderProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Ride_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("userId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Ride_coordinates_check" CHECK (
        "pickupLatitude" BETWEEN -90 AND 90 AND "dropoffLatitude" BETWEEN -90 AND 90 AND
        "pickupLongitude" BETWEEN -180 AND 180 AND "dropoffLongitude" BETWEEN -180 AND 180
    ),
    CONSTRAINT "Ride_driver_status_check" CHECK (
        "status" = 'CANCELLED' OR ("status" = 'REQUESTED' AND "driverId" IS NULL) OR
        ("status" IN ('ASSIGNED', 'IN_PROGRESS', 'COMPLETED') AND "driverId" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "Ride_riderId_requestKey_key" ON "Ride"("riderId", "requestKey");
CREATE INDEX "Ride_riderId_createdAt_id_idx" ON "Ride"("riderId", "createdAt", "id");
CREATE INDEX "Ride_driverId_createdAt_id_idx" ON "Ride"("driverId", "createdAt", "id");
CREATE INDEX "Ride_createdAt_id_idx" ON "Ride"("createdAt", "id");

CREATE UNIQUE INDEX "Ride_active_rider_key" ON "Ride"("riderId")
    WHERE "status" IN ('REQUESTED', 'ASSIGNED', 'IN_PROGRESS');
CREATE UNIQUE INDEX "Ride_active_driver_key" ON "Ride"("driverId")
    WHERE "status" IN ('ASSIGNED', 'IN_PROGRESS');
