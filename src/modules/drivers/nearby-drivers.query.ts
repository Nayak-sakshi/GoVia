import { Prisma } from '../../infrastructure/database/generated/client.js';
import type { NearbyDriversDto } from './driver-location.dto.js';

export const defaultRadiusMeters = 5000;

export function nearbyDriversQuery(
  { latitude, longitude, radiusMeters, limit }: NearbyDriversDto,
  lockForAssignment = false,
) {
  return Prisma.sql`
      WITH pickup AS (
        SELECT ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography AS point
      )
      SELECT loc."driverId", ST_Distance(loc.point, pickup.point) AS "distanceMeters"
      FROM "DriverLocation" loc
      JOIN "DriverProfile" driver ON driver."userId" = loc."driverId"
      JOIN "Vehicle" vehicle ON vehicle."driverId" = loc."driverId"
      CROSS JOIN pickup
      WHERE driver.available AND loc."reportedAt" >= statement_timestamp() - interval '2 minutes'
        AND ST_DWithin(loc.point, pickup.point, ${radiusMeters}::double precision)
        AND NOT EXISTS (
          SELECT 1 FROM "Ride" ride
          WHERE ride."driverId" = loc."driverId" AND ride.status IN ('ASSIGNED', 'IN_PROGRESS')
        )
      ORDER BY "distanceMeters", loc."driverId"
      LIMIT ${limit}
      ${lockForAssignment ? Prisma.sql`FOR UPDATE OF driver SKIP LOCKED` : Prisma.empty}
  `;
}
