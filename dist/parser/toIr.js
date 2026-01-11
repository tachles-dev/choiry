"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toIR = toIR;
const mapType_1 = require("../core/mapType");
function tableKey(schema, name) {
    return schema ? `${schema}.${name}` : name;
}
function toIR(input, options) {
    const enumsMap = new Map();
    for (const e of input.enums ?? []) {
        enumsMap.set(e.name, [...e.values]);
    }
    const tables = new Map();
    for (const entity of input.entities) {
        const cols = entity.attributes.map((attr) => {
            // If it's a known enum, treat it as enum scalar.
            const enumValues = enumsMap.get(attr.type);
            if (enumValues) {
                return {
                    name: attr.name,
                    originalType: attr.type,
                    scalarType: "enum",
                    nullable: attr.nullable,
                    hasDefault: attr.defaultValue !== undefined,
                    semantic: "none",
                    enumValues: [...enumValues],
                };
            }
            const ctx = options.diagnostics
                ? { diagnostics: options.diagnostics, entity: entity.name, attribute: attr.name }
                : { entity: entity.name, attribute: attr.name };
            const mapped = (0, mapType_1.mapRawTypeToScalar)(options.dialect, attr.type, ctx);
            return {
                name: attr.name,
                originalType: attr.type,
                scalarType: mapped.scalar,
                nullable: attr.nullable,
                hasDefault: attr.defaultValue !== undefined,
                semantic: "none",
            };
        });
        const key = tableKey(entity.schema, entity.name);
        tables.set(key, {
            name: entity.name,
            ...(entity.schema ? { schema: entity.schema } : {}),
            columns: cols,
            primaryKey: [...entity.primaryKey],
            unique: [...(entity.unique ?? [])].map((u) => ({ columns: [...u.columns] })),
        });
    }
    // Attach FK references to columns
    for (const rel of input.relationships) {
        const fromKey = tableKey(undefined, rel.from.entity);
        const table = tables.get(fromKey);
        if (!table)
            continue;
        const col = table.columns.find((c) => c.name === rel.from.attribute);
        if (!col)
            continue;
        col.references = {
            table: rel.to.entity,
            column: rel.to.attribute,
            ...(rel.onDelete ? { onDelete: rel.onDelete } : {}),
        };
    }
    return {
        dialect: options.dialectName ?? options.dialect.name,
        tables,
        relations: [],
        enums: enumsMap,
    };
}
//# sourceMappingURL=toIr.js.map