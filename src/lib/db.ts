import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "@/db/schema";

const url = process.env.DATABASE_URL ?? "file:./local.db";

export const client = createClient({ url });
export const db = drizzle(client, { schema });

export type Db = typeof db;
