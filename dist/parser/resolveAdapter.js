"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveAdapterFromPaths = resolveAdapterFromPaths;
const prisma_1 = require("./adapters/prisma");
const postgresSql_1 = require("./adapters/postgresSql");
const merge_1 = require("./merge");
function resolveAdapterFromPaths(paths) {
    const lower = paths.map((p) => p.toLowerCase());
    const hasPrisma = lower.some((p) => p.endsWith(".prisma"));
    const hasSql = lower.some((p) => p.includes(".sql"));
    if (hasPrisma && hasSql) {
        return {
            name: "composite",
            filePatterns: [...new Set([...prisma_1.prismaAdapter.filePatterns, ...postgresSql_1.postgresSqlAdapter.filePatterns])],
            async parse(p) {
                const [prisma, sql] = await Promise.all([
                    prisma_1.prismaAdapter.parse(p.filter((x) => x.toLowerCase().endsWith(".prisma"))),
                    postgresSql_1.postgresSqlAdapter.parse(p.filter((x) => x.toLowerCase().includes(".sql"))),
                ]);
                return (0, merge_1.mergeRawSchemaInputs)([prisma, sql]);
            },
        };
    }
    if (hasPrisma)
        return prisma_1.prismaAdapter;
    if (hasSql)
        return postgresSql_1.postgresSqlAdapter;
    return undefined;
}
//# sourceMappingURL=resolveAdapter.js.map