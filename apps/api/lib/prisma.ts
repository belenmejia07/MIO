import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
};

const PRISMA_ONLY_PARAMS = [
  "connection_limit",
  "max_idle_connection_lifetime",
  "pool_timeout",
  "socket_timeout",
];

function pgConnectionString(raw: string): string {
  const url = new URL(raw);
  for (const key of PRISMA_ONLY_PARAMS) {
    url.searchParams.delete(key);
  }
  if (url.searchParams.get("connect_timeout") === "0") {
    url.searchParams.delete("connect_timeout");
  }
  return url.toString();
}

/** Cliente dentro de `prisma.$transaction(async (tx) => ...)` */
export type PrismaTransaction = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;

export function getPrisma(): PrismaClient {
  if (globalForPrisma.prisma) return globalForPrisma.prisma;

  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error("DATABASE_URL is required when MOCK_API=false");
  }

  const connectionString = pgConnectionString(raw);
  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({
    adapter: new PrismaPg(pool),
  });

  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prisma;
    globalForPrisma.pgPool = pool;
  }

  return prisma;
}
