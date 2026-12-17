import { createClient } from "@libsql/client";
import { drizzle as drizzleLibsql } from "drizzle-orm/libsql";
import { drizzle as drizzleD1 } from "drizzle-orm/d1";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import * as schema from "@/db/schema";

/**
 * Database resolution:
 * - Local `next dev` (NODE_ENV=development): local SQLite file via libSQL
 *   (unchanged demo workflow; seed/migrate scripts use the same file).
 * - Production (OpenNext Worker / preview): Cloudflare D1 binding `DB`
 *   from the request's Cloudflare context, via the Drizzle D1 driver.
 * - FORCE_D1=1 forces the D1 path locally (parity testing against
 *   `wrangler dev` local D1).
 *
 * Call sites keep using the exported `db` proxy; transactions are real
 * on libSQL and sequential-emulated on D1 (D1 has no interactive
 * transactions — only atomic batch()).
 */

type Schema = typeof schema;
type LibsqlDb = ReturnType<typeof drizzleLibsql<Schema>>;

let localDb: LibsqlDb | null = null;
const d1Cache = new WeakMap<object, ReturnType<typeof drizzleD1<Schema>>>();

function getLocalDb(): LibsqlDb {
  if (!localDb) {
    const url = process.env.DATABASE_URL ?? "file:./local.db";
    localDb = drizzleLibsql(createClient({ url }), { schema });
  }
  return localDb;
}

export function resolveDb(): { db: LibsqlDb; isD1: false } | { db: ReturnType<typeof drizzleD1<Schema>>; isD1: true } {
  const forceD1 = process.env.FORCE_D1 === "1";
  if (process.env.NODE_ENV === "production" || forceD1) {
    try {
      const ctx = getCloudflareContext();
      const d1 = (ctx.env as unknown as { DB?: unknown }).DB as
        | Parameters<typeof drizzleD1<Schema>>[0]
        | undefined;
      if (d1) {
        let cached = d1Cache.get(d1 as object);
        if (!cached) {
          cached = drizzleD1(d1, { schema });
          d1Cache.set(d1 as object, cached);
        }
        return { db: cached, isD1: true };
      }
    } catch {
      // Outside a Worker request (scripts, build analysis) — fall through to local.
    }
  }
  return { db: getLocalDb(), isD1: false };
}

async function runTransaction<T>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cb: (tx: any) => Promise<T>,
): Promise<T> {
  const { db: real, isD1 } = resolveDb();
  if (isD1) {
    // D1 has no interactive transactions. Writes execute sequentially
    // against the D1 driver; uniqueness constraints remain the backstop.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return cb(real as any);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (real as any).transaction(cb);
}

export const db = new Proxy({} as LibsqlDb, {
  get(_target, prop) {
    if (prop === "transaction") return runTransaction;
    const { db: real } = resolveDb();
    const value = Reflect.get(real as object, prop, real);
    return typeof value === "function"
      ? (value as (...args: unknown[]) => unknown).bind(real)
      : value;
  },
});

export type Db = LibsqlDb;
