"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.postgresDialect = void 0;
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
// Explicit lookup-based mapping (no fuzzy includes)
const normalizedToScalar = {
    // integers
    int: "integer",
    int2: "integer",
    int4: "integer",
    int8: "integer",
    integer: "integer",
    bigint: "integer",
    smallint: "integer",
    serial: "integer",
    bigserial: "integer",
    // strings
    text: "string",
    varchar: "string",
    character: "string",
    "character varying": "string",
    char: "string",
    bpchar: "string",
    // booleans
    bool: "boolean",
    boolean: "boolean",
    // floats/decimals
    real: "float",
    float4: "float",
    float8: "float",
    "double precision": "float",
    numeric: "float",
    decimal: "float",
    money: "float",
    // datetime
    date: "datetime",
    timestamp: "datetime",
    timestamptz: "datetime",
    "timestamp with time zone": "datetime",
    "timestamp without time zone": "datetime",
    time: "datetime",
    timetz: "datetime",
    // json
    json: "json",
    jsonb: "json",
    // uuid
    uuid: "uuid",
};
exports.postgresDialect = {
    name: "postgres",
    normalize(rawType) {
        // normalize common decorations: varchar(255) -> varchar, numeric(10,2) -> numeric
        // arrays: int[] -> int
        const trimmed = rawType.trim();
        const withoutParens = trimmed.replace(/\([^)]*\)/g, "");
        const withoutArray = withoutParens.replace(/\[\s*\]$/g, "");
        const collapsedWs = withoutArray.replace(/\s+/g, " ").trim();
        return collapsedWs.toLowerCase();
    },
    toScalar(normalized) {
        return normalizedToScalar[normalized] ?? "unknown";
    },
    toTypeScript(scalar) {
        return scalarToTs[scalar];
    },
};
//# sourceMappingURL=postgres.js.map