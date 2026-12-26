import "server-only";
import postgres from "postgres";
import { randomBytes } from "node:crypto";
import { SCHEMA_SQL } from "./schema";

type Sql = ReturnType<typeof postgres>;

const globalForDb = globalThis as unknown as { __acSql?: Sql; __acSchema?: Promise<void>; __acSecret?: string };

/** The signing key: AUTH_SECRET if set, otherwise a random key made once and kept in the database. */
export function portalSecret(): string | undefined {
  return process.env.AUTH_SECRET || globalForDb.__acSecret;
}

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL;
}

export function isPortalConfigured(): boolean {
  return Boolean(databaseUrl());
}

function makeSql(): Sql {
  const url = databaseUrl();
  if (!url) throw new Error("Staff portal database is not set up yet.");
  const local = /localhost|127\.0\.0\.1/.test(url);
  return postgres(url, {
    ssl: local ? false : "require",
    max: 3,
    idle_timeout: 20,
    connect_timeout: 15,
    prepare: false,
    onnotice: () => {}, // the setup script's "already exists, skipping" notices filled the logs
  });
}

export function sql(): Sql {
  if (!globalForDb.__acSql) globalForDb.__acSql = makeSql();
  return globalForDb.__acSql;
}

/** Creates the portal tables once per server start. Safe to run many times. */
export async function db(): Promise<Sql> {
  const s = sql();
  if (!globalForDb.__acSchema) {
    globalForDb.__acSchema = s.unsafe(SCHEMA_SQL).then(async () => {
      // Who can take which shifts now comes from the title table. Log anyone already on a shift their title can't take.
      const [{ off }] = await s<{ off: number }[]>`select count(*)::int as off from portal_signups su join portal_shifts sh on sh.id = su.shift_id
        where su.status = 'active' and sh.ends_at > now() and not portal_can_take(su.user_id, sh.id)`;
      const [{ rights }] = await s<{ rights: number }[]>`select count(*)::int as rights from portal_title_rights`;
      console.log(`AC_SCHEMA title table: ${rights} checked box(es); ${off} upcoming sign-up(s) a title can't take`);
      if (process.env.AUTH_SECRET) return;
      // The live site must have its own key outside the database, or a database copy would unlock two-step secrets.
      if (process.env.VERCEL_ENV === "production") throw new Error("AUTH_SECRET must be set for the live site.");
      await s`insert into portal_settings (key, value) values ('secret', ${randomBytes(48).toString("base64url")}) on conflict do nothing`;
      const [row] = await s<{ value: string }[]>`select value from portal_settings where key = 'secret'`;
      globalForDb.__acSecret = row.value;
    }).catch((e) => {
      globalForDb.__acSchema = undefined;
      throw e;
    });
  }
  await globalForDb.__acSchema;
  return s;
}
