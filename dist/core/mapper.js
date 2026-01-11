"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TypeMapper = void 0;
const mapType_1 = require("./mapType");
/**
 * Legacy compatibility shim.
 *
 * Prefer `mapRawTypeToScalar` + analyzer-based semantic tagging.
 */
class TypeMapper {
    dialect;
    diagnostics;
    constructor(dialect, diagnostics) {
        this.dialect = dialect;
        this.diagnostics = diagnostics;
    }
    toScalar(rawType) {
        const ctx = this.diagnostics ? { diagnostics: this.diagnostics } : {};
        return (0, mapType_1.mapRawTypeToScalar)(this.dialect, rawType, ctx).scalar;
    }
}
exports.TypeMapper = TypeMapper;
//# sourceMappingURL=mapper.js.map