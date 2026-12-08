BEGIN;

CREATE TABLE "RideOutboxEvent" (
    "id" BIGSERIAL PRIMARY KEY,
    "rideId" UUID NOT NULL,
    "riderId" UUID NOT NULL,
    "driverId" UUID,
    "status" "RideStatus" NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),
    "publishedAt" TIMESTAMPTZ(3)
);

CREATE INDEX "RideOutboxEvent_publishedAt_id_idx" ON "RideOutboxEvent" ("publishedAt", "id");
CREATE INDEX "RideOutboxEvent_rideId_id_idx" ON "RideOutboxEvent" ("rideId", "id");

CREATE FUNCTION record_ride_status_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD."status" IS NOT DISTINCT FROM NEW."status" THEN
        RETURN NULL;
    END IF;
    INSERT INTO "RideOutboxEvent" ("rideId", "riderId", "driverId", "status")
    VALUES (NEW."id", NEW."riderId", NEW."driverId", NEW."status");
    RETURN NULL;
END;
$$;

CREATE TRIGGER ride_status_outbox
AFTER INSERT OR UPDATE OF "status" ON "Ride"
FOR EACH ROW EXECUTE FUNCTION record_ride_status_event();

COMMIT;
