import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

export type NotificationIntegrationInfra = {
  databaseUrl: string;
  smtpHost: string;
  smtpPort: number;
  mailpitApiUrl: string;
  emailFrom: string;
};

type Started = {
  postgres: StartedPostgreSqlContainer;
  mailpit: StartedTestContainer;
  urls: NotificationIntegrationInfra;
};

const RUNTIME_FILE = join(__dirname, '.integration-runtime.json');

let started: Started | undefined;
let starting: Promise<NotificationIntegrationInfra> | undefined;

const LOCAL_DATABASE_URL =
  'postgresql://notification_svc:change-me@localhost:5432/fiapx?schema=notification&connection_limit=3&sslmode=disable';
const LOCAL_SMTP_HOST = 'localhost';
const LOCAL_SMTP_PORT = 1025;
const LOCAL_MAILPIT_API = 'http://localhost:8025';
const LOCAL_EMAIL_FROM = 'noreply@example.com';

function preferLocalCompose(): boolean {
  if (process.env.CI === 'true' || process.env.USE_TESTCONTAINERS === 'true') {
    return false;
  }
  return true;
}

async function canReachPostgres(url: string): Promise<boolean> {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 1_500 });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function canReachMailpit(apiUrl: string): Promise<boolean> {
  try {
    const response = await fetch(`${apiUrl}/api/v1/info`, { signal: AbortSignal.timeout(1_500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function bootstrapPostgres(postgres: StartedPostgreSqlContainer): Promise<string> {
  const baseUrl = postgres.getConnectionUri();
  const client = new Client({ connectionString: baseUrl });
  await client.connect();
  try {
    await client.query('CREATE EXTENSION IF NOT EXISTS citext');
    await client.query('CREATE SCHEMA IF NOT EXISTS notification');
    await client.query('GRANT ALL ON SCHEMA notification TO CURRENT_USER');
    await client.query('GRANT USAGE ON SCHEMA public TO CURRENT_USER');
  } finally {
    await client.end();
  }

  const databaseUrl = `${baseUrl}?schema=notification&connection_limit=3&sslmode=disable`;
  execFileSync('yarn', ['prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
  });
  return databaseUrl;
}

async function startTestcontainers(): Promise<NotificationIntegrationInfra> {
  const [postgres, mailpit] = await Promise.all([
    new PostgreSqlContainer('postgres:16-alpine').withDatabase('fiapx').start(),
    new GenericContainer('axllent/mailpit:v1.21')
      .withExposedPorts(1025, 8025)
      .withWaitStrategy(Wait.forHttp('/readyz', 8025).forStatusCode(200))
      .start(),
  ]);

  const databaseUrl = await bootstrapPostgres(postgres);
  const smtpPort = mailpit.getMappedPort(1025);
  const mailpitApiPort = mailpit.getMappedPort(8025);
  const urls: NotificationIntegrationInfra = {
    databaseUrl,
    smtpHost: mailpit.getHost(),
    smtpPort,
    mailpitApiUrl: `http://${mailpit.getHost()}:${mailpitApiPort}`,
    emailFrom: LOCAL_EMAIL_FROM,
  };

  started = { postgres, mailpit, urls };
  writeFileSync(RUNTIME_FILE, JSON.stringify(urls), 'utf8');
  return urls;
}

/**
 * Prefer local compose when reachable; otherwise start Testcontainers (CI).
 */
export async function ensureNotificationIntegrationInfra(): Promise<NotificationIntegrationInfra> {
  if (started) {
    return started.urls;
  }
  if (existsSync(RUNTIME_FILE)) {
    const cached = JSON.parse(readFileSync(RUNTIME_FILE, 'utf8')) as NotificationIntegrationInfra;
    if (
      (await canReachPostgres(cached.databaseUrl)) &&
      (await canReachMailpit(cached.mailpitApiUrl))
    ) {
      return cached;
    }
  }

  if (preferLocalCompose()) {
    const local: NotificationIntegrationInfra = {
      databaseUrl: process.env.DATABASE_URL ?? LOCAL_DATABASE_URL,
      smtpHost: process.env.SMTP_HOST ?? LOCAL_SMTP_HOST,
      smtpPort: Number(process.env.SMTP_PORT ?? LOCAL_SMTP_PORT),
      mailpitApiUrl: process.env.MAILPIT_API_URL ?? LOCAL_MAILPIT_API,
      emailFrom: process.env.EMAIL_FROM ?? LOCAL_EMAIL_FROM,
    };
    if (
      (await canReachPostgres(local.databaseUrl)) &&
      (await canReachMailpit(local.mailpitApiUrl))
    ) {
      return local;
    }
  }

  if (!starting) {
    starting = startTestcontainers().finally(() => {
      starting = undefined;
    });
  }
  return starting;
}

export async function stopNotificationIntegrationInfra(): Promise<void> {
  if (!started) {
    return;
  }
  const current = started;
  started = undefined;
  await Promise.allSettled([current.postgres.stop(), current.mailpit.stop()]);
}
