import type { SqlExecutor } from "../choiry";

import { prisma } from "./prisma";

// A small adapter that lets the generated `raw-sql` queries run on Prisma.
// Note: Prisma labels this API "Unsafe" because the SQL string is dynamic.
// In our setup the SQL string is generated at build time (not user input) and values are passed as parameters.
export const prismaSqlExecutor: SqlExecutor = {
  async query<T = unknown>(sql: string, params: readonly unknown[]): Promise<T[]> {
    return (await prisma.$queryRawUnsafe(sql, ...(params as unknown[]))) as T[];
  },
};
