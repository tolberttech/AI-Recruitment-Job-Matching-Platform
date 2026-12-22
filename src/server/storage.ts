import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

/** Private object storage. Nothing here is ever served by public URL. */
interface Storage {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const local: Storage = (() => {
  const file = (key: string) => {
    const root = path.resolve(/* turbopackIgnore: true */ process.env.STORAGE_LOCAL_DIR || "./storage");
    const p = path.resolve(root, key);
    if (!p.startsWith(root + path.sep)) throw new Error("Invalid storage key");
    return p;
  };
  return {
    async put(key, data) {
      const p = file(key);
      await mkdir(path.dirname(p), { recursive: true, mode: 0o700 });
      await writeFile(p, data, { mode: 0o600 });
    },
    get: (key) => readFile(file(key)),
    remove: (key) => rm(file(key), { force: true }),
  };
})();

function s3(): Storage {
  const client = new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: !!process.env.S3_ENDPOINT,
    credentials: process.env.S3_ACCESS_KEY_ID ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! } : undefined,
  });
  const Bucket = process.env.S3_BUCKET!;
  return {
    async put(Key, Body, ContentType) { await client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType })); },
    async get(Key) { return Buffer.from(await (await client.send(new GetObjectCommand({ Bucket, Key }))).Body!.transformToByteArray()); },
    async remove(Key) { await client.send(new DeleteObjectCommand({ Bucket, Key })); },
  };
}

let remote: Storage | undefined;
export const storage = (): Storage => (process.env.STORAGE_DRIVER === "s3" ? (remote ??= s3()) : local);
export const newKey = (folder: string, ext: string) => `${folder}/${randomUUID()}.${ext}`;
