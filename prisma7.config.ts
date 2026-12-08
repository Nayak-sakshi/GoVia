import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Client generation also runs in environments without database credentials.
  datasource: { url: process.env.DATABASE_URL },
});
