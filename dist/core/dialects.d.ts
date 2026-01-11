import { postgresDialect } from "./dialects/postgres";
import { prismaDialect } from "./dialects/prisma";
export type { DialectMapper } from "./dialects/types";
export { postgresDialect, prismaDialect };
export declare function getDialectMapper(name: string): import("./dialects/types").DialectMapper | undefined;
//# sourceMappingURL=dialects.d.ts.map