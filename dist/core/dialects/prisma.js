"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prismaDialect = void 0;
const scalarToTs = {
    string: "string",
    integer: "number",
    float: "number",
    boolean: "boolean",
    datetime: "Date",
    json: "unknown",
    uuid: "string",
    enum: "string",
    unknown: "unknown",
};
// Prisma schema language scalar types (explicit mapping)
const normalizedToScalar = {
    String: "string",
    Int: "integer",
    BigInt: "integer",
    Float: "float",
    Decimal: "float",
    Boolean: "boolean",
    DateTime: "datetime",
    Json: "json",
    Bytes: "unknown",
};
exports.prismaDialect = {
    name: "prisma",
    normalize(rawType) {
        // Prisma decorations: optional marker '?', list '[]'
        // Keep case (Prisma types are case-sensitive)
        const trimmed = rawType.trim();
        const withoutOptional = trimmed.endsWith("?") ? trimmed.slice(0, -1) : trimmed;
        const withoutList = withoutOptional.endsWith("[]")
            ? withoutOptional.slice(0, -2)
            : withoutOptional;
        return withoutList.trim();
    },
    toScalar(normalized) {
        // unknown: could be model reference or enum; adapter/analyzer can refine later
        return normalizedToScalar[normalized] ?? "unknown";
    },
    toTypeScript(scalar) {
        return scalarToTs[scalar];
    },
};
//# sourceMappingURL=prisma.js.map