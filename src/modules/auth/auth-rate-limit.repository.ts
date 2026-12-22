import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class AuthRateLimitRepository {
  constructor(private readonly prisma: PrismaService) {}

  async consume(key: string, limit: number): Promise<number> {
    // Serialize competing attempts on the same key. Rejected requests never extend the window.
    const [result] = await this.prisma.$queryRaw<{ retryAfter: number; attempts: number }[]>`
      INSERT INTO "AuthRateLimit" AS bucket ("key", "attempts", "expiresAt")
      VALUES (${key}, 1, statement_timestamp() + interval '60 seconds')
      ON CONFLICT ("key") DO UPDATE SET
        "attempts" = CASE WHEN bucket."expiresAt" <= statement_timestamp() THEN 1
                          ELSE LEAST(bucket."attempts" + 1, ${limit}::int + 1) END,
        "expiresAt" = CASE WHEN bucket."expiresAt" <= statement_timestamp() THEN EXCLUDED."expiresAt"
                           ELSE bucket."expiresAt" END
      RETURNING "attempts", CASE WHEN "attempts" > ${limit} THEN
        CEIL(EXTRACT(EPOCH FROM ("expiresAt" - statement_timestamp())))::int
        ELSE 0 END AS "retryAfter"
    `;
    // Clean up in a separate statement so a counter update only locks its own row.
    if (result.attempts === 1) {
      await this.prisma.$executeRaw`
        DELETE FROM "AuthRateLimit" WHERE "key" IN (
          SELECT "key" FROM "AuthRateLimit" WHERE "expiresAt" <= statement_timestamp()
          ORDER BY "expiresAt" LIMIT 32 FOR UPDATE SKIP LOCKED
        )
      `;
    }
    return result.retryAfter;
  }
}
