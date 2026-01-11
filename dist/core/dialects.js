"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prismaDialect = exports.postgresDialect = void 0;
exports.getDialectMapper = getDialectMapper;
const postgres_1 = require("./dialects/postgres");
Object.defineProperty(exports, "postgresDialect", { enumerable: true, get: function () { return postgres_1.postgresDialect; } });
const prisma_1 = require("./dialects/prisma");
Object.defineProperty(exports, "prismaDialect", { enumerable: true, get: function () { return prisma_1.prismaDialect; } });
function getDialectMapper(name) {
    switch (name) {
        case "postgres":
            return postgres_1.postgresDialect;
        case "prisma":
            return prisma_1.prismaDialect;
        default:
            return undefined;
    }
}
//# sourceMappingURL=dialects.js.map