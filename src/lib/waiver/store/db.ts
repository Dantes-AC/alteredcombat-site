import "server-only";
import postgres from "postgres";
import { SCHEMA_SQL } from "./schema";
import { seedSamples } from "./samples";

export type Sql = ReturnType<typeof postgres>;

const kept = globalThis as unknown as { __waiverSql?: Sql; __waiverReady?: Promise<void> };

/** Waivers get a database of their own. Until that one exists, the preview keeps made-up waivers in a separate corner of the preview database. */
function url(): string | undefined {
  return process.env.WAIVER_DATABASE_URL || (isPreview() ? process.env.DATABASE_URL || process.env.POSTGRES_URL : undefined);
}

/** Has to say preview or development. Anything else, a missing setting included, counts as the live site. */
export function isPreview(): boolean {
  return process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "development";
}

export function storeReady(): boolean {
  return Boolean(url());
}

function sql(): Sql {
  if (!kept.__waiverSql) {
    const at = url();
    if (!at) throw new Error("The waiver database isn't connected.");
    kept.__waiverSql = postgres(at, {
      ssl: /localhost|127\.0\.0\.1/.test(at) ? false : "require",
      max: 3, idle_timeout: 20, connect_timeout: 15, prepare: false, onnotice: () => {},
    });
  }
  return kept.__waiverSql;
}

/** The database, with its tables in place. */
export async function db(): Promise<Sql> {
  const s = sql();
  kept.__waiverReady ??= setUp(s).catch((e) => {
    kept.__waiverReady = undefined;
    throw e;
  });
  await kept.__waiverReady;
  return s;
}

async function setUp(s: Sql) {
  // One server at a time, or two starting together trip over each other making the same tables.
  await s.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(7230145)`;
    await tx.unsafe(SCHEMA_SQL);
    if (isPreview()) await seedSamples(tx as unknown as Sql);
  });
}
