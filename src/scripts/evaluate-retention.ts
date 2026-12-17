import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { evaluateRetention } from "../lib/services";
import * as schema from "../db/schema";

async function main() {
  const client = createClient({
    url: process.env.DATABASE_URL ?? "file:./local.db",
  });
  const db = drizzle(client, { schema });
  const [org] = await db.select().from(schema.organisations).limit(1);
  if (!org) throw new Error("No organisation found — run db:migrate && db:seed first");
  const [actor] = await db.select({ id: schema.user.id }).from(schema.user).limit(1);
  if (!actor) throw new Error("No users found — run db:seed first");
  const result = await evaluateRetention(org.id, actor.id);
  console.log(`Retention evaluated for ${org.name}: ${result.created} new, ${result.resolved} resolved.`);
  client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
