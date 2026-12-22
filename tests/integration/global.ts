import { execSync } from "node:child_process";

export const TEST_DB = process.env.TEST_DATABASE_URL || "postgresql://app:app@localhost:5432/ata_test";

export default function setup() {
  if (!/test/.test(new URL(TEST_DB).pathname)) throw new Error("Refusing to run: the test database name must contain 'test'");
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: TEST_DB, DIRECT_DATABASE_URL: "" }, stdio: "pipe" });
}
