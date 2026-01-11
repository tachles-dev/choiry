import type { SchemaAdapter } from "./adapter";
import { prismaAdapter } from "./adapters/prisma";
import { postgresSqlAdapter } from "./adapters/postgresSql";
import { mergeRawSchemaInputs } from "./merge";

export function resolveAdapterFromPaths(paths: string[]): SchemaAdapter | undefined {
  const lower = paths.map((p) => p.toLowerCase());

  const hasPrisma = lower.some((p) => p.endsWith(".prisma"));
  const hasSql = lower.some((p) => p.includes(".sql"));

  if (hasPrisma && hasSql) {
    return {
      name: "composite",
      filePatterns: [...new Set([...prismaAdapter.filePatterns, ...postgresSqlAdapter.filePatterns])],
      async parse(p: string[]) {
        const [prisma, sql] = await Promise.all([
          prismaAdapter.parse(p.filter((x) => x.toLowerCase().endsWith(".prisma"))),
          postgresSqlAdapter.parse(p.filter((x) => x.toLowerCase().includes(".sql"))),
        ]);
        return mergeRawSchemaInputs([prisma, sql]);
      },
    } satisfies SchemaAdapter;
  }

  if (hasPrisma) return prismaAdapter;
  if (hasSql) return postgresSqlAdapter;

  return undefined;
}
