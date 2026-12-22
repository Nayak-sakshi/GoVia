export interface Environment {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  CORS_ORIGINS: string[];
  BODY_LIMIT_BYTES: number;
  DATABASE_URL: string;
  SWAGGER_ENABLED: boolean;
  JWT_SECRET: string;
  METRICS_TOKEN?: string;
  JWT_TTL_SECONDS: number;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
}

function integer(value: unknown, key: string, fallback: number, min: number, max: number): number {
  const input = value === undefined ? String(fallback) : String(value);
  const number = Number(input);
  if (!/^\d+$/.test(input) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new Error(`${key} must be an integer from ${min} to ${max}`);
  }
  return number;
}

function corsOrigins(value: unknown): string[] {
  if (value === undefined || value === '') return [];
  if (typeof value !== 'string') throw new Error('CORS_ORIGINS must be a comma-separated list of origins');
  return value.split(',').map(entry => {
    const origin = entry.trim();
    const url = URL.parse(origin);
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.origin !== origin) {
      throw new Error('CORS_ORIGINS requires exact HTTP or HTTPS origins without paths or trailing slashes');
    }
    return origin;
  });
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

  const keyId = values.RAZORPAY_KEY_ID || undefined;
  const metricsToken = values.METRICS_TOKEN || undefined;
  if (metricsToken !== undefined && (typeof metricsToken !== 'string'
    || !/^[A-Za-z0-9._~+/-]{32,}={0,2}$/.test(metricsToken) || metricsToken === jwtSecret)) {
    throw new Error('METRICS_TOKEN must be a dedicated bearer token of at least 32 characters');
  }
  const keySecret = values.RAZORPAY_KEY_SECRET || undefined;
  if ((keyId || keySecret) && (typeof keyId !== 'string' || !/^rzp_test_[A-Za-z0-9]+$/.test(keyId)
    || typeof keySecret !== 'string' || !keySecret.trim() || keySecret.trim() !== keySecret)) {
    throw new Error('Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET together using Test Mode credentials');
  }

  const webhookSecret = values.RAZORPAY_WEBHOOK_SECRET || undefined;
  if (webhookSecret !== undefined && (typeof webhookSecret !== 'string' || !webhookSecret.trim()
    || webhookSecret === keySecret)) {
    throw new Error('Use a dedicated RAZORPAY_WEBHOOK_SECRET for webhook signatures');
  }

  return {
    RAZORPAY_WEBHOOK_SECRET: webhookSecret,
    RAZORPAY_KEY_ID: keyId as string | undefined,
    RAZORPAY_KEY_SECRET: keySecret as string | undefined,
    NODE_ENV: nodeEnv,
    PORT: integer(values.PORT, 'PORT', 3000, 1, 65535),
    BODY_LIMIT_BYTES: integer(values.BODY_LIMIT_BYTES, 'BODY_LIMIT_BYTES', 102400, 1024, 10485760),
    CORS_ORIGINS: corsOrigins(values.CORS_ORIGINS),
    DATABASE_URL: databaseUrl,
    SWAGGER_ENABLED: swagger === 'true',
    JWT_SECRET: jwtSecret,
    METRICS_TOKEN: metricsToken,
    JWT_TTL_SECONDS: integer(values.JWT_TTL_SECONDS, 'JWT_TTL_SECONDS', 900, 60, 3600),
  };
}
