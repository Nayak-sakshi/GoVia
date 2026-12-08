CREATE TABLE "RiderNotification" (
    "eventId" BIGINT PRIMARY KEY,
    "riderId" UUID NOT NULL REFERENCES "RiderProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
    "rideId" UUID NOT NULL,
    "status" "RideStatus" NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "RiderNotification_riderId_occurredAt_eventId_idx"
    ON "RiderNotification" ("riderId", "occurredAt", "eventId");
