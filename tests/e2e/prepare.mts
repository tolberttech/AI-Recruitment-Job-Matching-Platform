import { execSync } from "node:child_process";
import { Client } from "pg";

// Starts every run from an empty, migrated and seeded database.
const url = new URL(process.env.DATABASE_URL!);
if (!/e2e/.test(url.pathname)) throw new Error("Not an e2e database");
const c = new Client({ connectionString: url.toString() });
await c.connect();
const { rows } = await c.query(`SELECT string_agg(format('%I', tablename), ', ') AS t FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`);
if (rows[0].t) await c.query(`TRUNCATE ${rows[0].t} CASCADE`);
await c.end();
execSync("npx prisma migrate deploy && npx tsx prisma/seed.ts", { stdio: "inherit", env: process.env });
