import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const make = () => new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DATABASE_POOL_MAX ?? 10) }) });
const g = globalThis as unknown as { __prisma?: ReturnType<typeof make> };
export const db = g.__prisma ?? make();
if (process.env.NODE_ENV !== "production") g.__prisma = db;

export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
