import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { TEST_DB } from "./global";

Object.assign(process.env, {
  DATABASE_URL: TEST_DB, STORAGE_DRIVER: "local", STORAGE_LOCAL_DIR: mkdtempSync(path.join(tmpdir(), "ata-")), AI_PROVIDER: "none", SMTP_URL: "", EMBEDDING_PROVIDER: "local",
  PAYSTACK_SECRET_KEY: "sk_test_x", STRIPE_SECRET_KEY: "sk_test_y", STRIPE_WEBHOOK_SECRET: "whsec_z", FLUTTERWAVE_WEBHOOK_HASH: "flw-hash", MOBILE_MONEY_INSTRUCTIONS: "test",
});
