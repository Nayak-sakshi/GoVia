CREATE TABLE "RideTransitionReceipt" (
    "rideId" UUID NOT NULL REFERENCES "Ride"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "actorId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "status" "RideStatus" NOT NULL,
    "driverId" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    PRIMARY KEY ("rideId", "actorId", "requestKey")
);
