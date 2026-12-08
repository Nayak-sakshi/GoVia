export interface Environment {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  DATABASE_URL: string;
  SWAGGER_ENABLED: boolean;
  JWT_SECRET: string;
  JWT_TTL_SECONDS: number;
}

function integer(value: unknown, key: string, fallback: number, min: number, max: number): number {
  const input = value === undefined ? String(fallback) : String(value);
  const number = Number(input);
  if (!/^\d+$/.test(input) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`${key} must be an integer from ${min} to ${max}`);
  }
  return number;
}

export function validateEnvironment(values: Record<string, unknown>): Environment {
  const nodeEnv = values.NODE_ENV ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test' && nodeEnv !== 'production') {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  const databaseUrl = values.DATABASE_URL;
  const parsed = typeof databaseUrl === 'string' ? URL.parse(databaseUrl) : null;
  if (typeof databaseUrl !== 'string' || !parsed || !['postgres:', 'postgresql:'].includes(parsed.protocol)
    || !parsed.hostname || !parsed.username || parsed.pathname.length < 2) {
    throw new Error('DATABASE_URL must be a PostgreSQL URL with a host, user, and database');
  }

  const swagger = values.SWAGGER_ENABLED ?? String(nodeEnv === 'development');
  if (swagger !== 'true' && swagger !== 'false') {
    throw new Error('SWAGGER_ENABLED must be true or false');
  }

  const jwtSecret = values.JWT_SECRET;
  if (typeof jwtSecret !== 'string' || Buffer.byteLength(jwtSecret, 'utf8') < 32
    || (nodeEnv === 'production' && jwtSecret.startsWith('replace-with-'))) {
    throw new Error('JWT_SECRET must contain at least 32 bytes and use a real secret in production');
  }

  return {
    NODE_ENV: nodeEnv,
    PORT: integer(values.PORT, 'PORT', 3000, 1, 65535),
    DATABASE_URL: databaseUrl,
    SWAGGER_ENABLED: swagger === 'true',
    JWT_SECRET: jwtSecret,
    JWT_TTL_SECONDS: integer(values.JWT_TTL_SECONDS, 'JWT_TTL_SECONDS', 900, 60, 3600),
  };
}
