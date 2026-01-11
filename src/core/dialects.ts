import { postgresDialect } from "./dialects/postgres";
import { prismaDialect } from "./dialects/prisma";

export type { DialectMapper } from "./dialects/types";
export { postgresDialect, prismaDialect };

export function getDialectMapper(name: string) {
  switch (name) {
    case "postgres":
      return postgresDialect;
    case "prisma":
      return prismaDialect;
    default:
      return undefined;
  }
}