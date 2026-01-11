"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mapRawTypeToScalar = mapRawTypeToScalar;
function mapRawTypeToScalar(dialect, rawType, ctx = {}) {
    const normalized = dialect.normalize(rawType);
    const scalar = dialect.toScalar(normalized);
    if (scalar === "unknown") {
        ctx.diagnostics?.add({
            level: "warn",
            code: "UNKNOWN_TYPE",
            message: `Unknown type '${rawType}' (normalized '${normalized}') for ${ctx.entity ?? "<unknown entity>"}.${ctx.attribute ?? "<unknown attribute>"}`,
            meta: {
                rawType,
                normalized,
                entity: ctx.entity ?? "",
                attribute: ctx.attribute ?? "",
                dialect: dialect.name,
            },
        });
    }
    return { normalized, scalar, tsType: dialect.toTypeScript(scalar) };
}
//# sourceMappingURL=mapType.js.map