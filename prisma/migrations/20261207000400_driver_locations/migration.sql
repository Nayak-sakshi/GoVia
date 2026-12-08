BEGIN;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE "DriverLocation" (
    "driverId" UUID PRIMARY KEY REFERENCES "DriverProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
    "point" geography(Point,4326) NOT NULL,
    "reportedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "DriverLocation_point_idx" ON "DriverLocation" USING GIST ("point");
COMMIT;
