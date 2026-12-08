CREATE TABLE "RiderProfile" (
    "userId" UUID NOT NULL,
    "phone" VARCHAR(16),
    CONSTRAINT "RiderProfile_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "RiderProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "DriverProfile" (
    "userId" UUID NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "DriverProfile_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "DriverProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "Vehicle" (
    "driverId" UUID NOT NULL,
    "plate" VARCHAR(16) NOT NULL,
    "make" VARCHAR(50) NOT NULL,
    "model" VARCHAR(50) NOT NULL,
    "color" VARCHAR(30) NOT NULL,
    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("driverId"),
    CONSTRAINT "Vehicle_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "DriverProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Vehicle_plate_key" ON "Vehicle"("plate");

INSERT INTO "RiderProfile" ("userId") SELECT "id" FROM "User" WHERE "role" = 'RIDER';
INSERT INTO "DriverProfile" ("userId") SELECT "id" FROM "User" WHERE "role" = 'DRIVER';
