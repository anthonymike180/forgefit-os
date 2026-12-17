import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { resolveDb } from "./db";

/**
 * Better Auth is constructed per resolved database instance (local libSQL
 * in development, Cloudflare D1 in production) and cached per instance.
 * Module-level construction is avoided because the D1 binding only exists
 * inside a Worker request (getCloudflareContext).
 */
function buildAuth(dbInstance: unknown) {
  return betterAuth({
    secret:
      process.env.BETTER_AUTH_SECRET ??
      "forgefit-local-demo-secret-not-for-production-0123456789",
    baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
    database: drizzleAdapter(dbInstance as never, { provider: "sqlite" }),
    emailAndPassword: {
      enabled: true,
    },
    plugins: [nextCookies()],
  });
}

type AuthInstance = ReturnType<typeof buildAuth>;
const cache = new WeakMap<object, AuthInstance>();

export function getAuth(): AuthInstance {
  const { db } = resolveDb();
  const cached = cache.get(db as object);
  if (cached) return cached;
  const auth = buildAuth(db);
  cache.set(db as object, auth);
  return auth;
}
