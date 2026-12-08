CREATE TABLE "RideFare" (
    "rideId" UUID PRIMARY KEY REFERENCES "Ride"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "currency" CHAR(3) NOT NULL CHECK ("currency" = 'INR'),
    "baseFarePaise" INTEGER NOT NULL CHECK ("baseFarePaise" >= 0),
    "perKilometerPaise" INTEGER NOT NULL CHECK ("perKilometerPaise" >= 0),
    "distanceMeters" INTEGER NOT NULL CHECK ("distanceMeters" >= 0),
    "distanceFarePaise" INTEGER NOT NULL CHECK ("distanceFarePaise" >= 0),
    "totalPaise" INTEGER NOT NULL CHECK ("totalPaise" = "baseFarePaise" + "distanceFarePaise")
);
