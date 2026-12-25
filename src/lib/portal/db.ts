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
      // A shift whose title and "senior crew only" mark disagree follows its title. Only the mark changes.
      // A shift that someone without a senior title is already on is left as it is, and counted in the log.
      const fixed = await s`update portal_shifts sh set senior_only = t.senior from portal_crew_titles t
        where sh.title is not null and lower(sh.title) = lower(t.name) and sh.senior_only <> t.senior
          and not (t.senior and exists (select 1 from portal_signups su join portal_users u on u.id = su.user_id
                   where su.shift_id = sh.id and su.status = 'active' and not u.senior))
        returning sh.id`;
      const [{ left }] = await s<{ left: number }[]>`select count(*)::int as left from portal_shifts sh join portal_crew_titles t on lower(t.name) = lower(sh.title) where sh.senior_only <> t.senior`;
      if (fixed.length || left) console.log(`AC_SCHEMA crew titles: ${fixed.length} shift(s) now follow their title for senior crew only; ${left} left as they were`);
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
