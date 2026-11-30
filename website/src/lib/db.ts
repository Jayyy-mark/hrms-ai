import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const logQueries =
  process.env.PRISMA_LOG_QUERIES === "1" || process.env.PRISMA_LOG_QUERIES === "true";

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: logQueries
      ? ["query", "error", "warn"]
      : process.env.NODE_ENV === "development"
        ? ["error", "warn"]
        : ["error"],
  });

globalForPrisma.prisma = db;

/**
 * Case-insensitive `contains` filter across both PostgreSQL (`mode: "insensitive"`)
 * and MySQL (collation-based case-insensitivity, where Prisma rejects `mode`).
 */
export function containsText(value: string): { contains: string } {
  const url = process.env.DATABASE_URL ?? "";
  const isPostgres = url.startsWith("postgres://") || url.startsWith("postgresql://");
  return (isPostgres ? { contains: value, mode: "insensitive" } : { contains: value }) as {
    contains: string;
  };
}