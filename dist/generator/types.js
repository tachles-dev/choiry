"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rowTypeName = rowTypeName;
exports.columnTsType = columnTsType;
exports.kyselyTableKey = kyselyTableKey;
const naming_1 = require("../utils/naming");
function rowTypeName(table) {
    return (0, naming_1.toPascalCase)(table.name);
}
function columnTsType(col) {
    const base = (() => {
        switch (col.scalarType) {
            case "string":
            case "uuid":
                return "string";
            case "integer":
            case "float":
                return "number";
            case "boolean":
                return "boolean";
            case "datetime":
                return "Date";
            case "json":
            case "unknown":
                return "unknown";
            case "enum":
                // Use the original enum name (adapter-provided) if present.
                return col.originalType;
        }
    })();
    return col.nullable ? `${base} | null` : base;
}
function kyselyTableKey(tableKey, table) {
    // For MVP: use the IR map key (stable) as both DB key and SQL table name.
    // Future: configurable naming + schema-aware mapping.
    void table;
    return tableKey;
}
//# sourceMappingURL=types.js.map