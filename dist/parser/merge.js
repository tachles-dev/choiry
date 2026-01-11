"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mergeRawSchemaInputs = mergeRawSchemaInputs;
function mergeRawSchemaInputs(inputs) {
    const entities = new Map();
    const relationships = [];
    const enums = new Map();
    for (const input of inputs) {
        for (const e of input.entities) {
            // Key by schema-qualified name if present
            const key = e.schema ? `${e.schema}.${e.name}` : e.name;
            entities.set(key, e);
        }
        relationships.push(...input.relationships);
        for (const en of input.enums ?? []) {
            enums.set(en.name, [...en.values]);
        }
    }
    const merged = {
        entities: [...entities.entries()]
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([, e]) => e),
        relationships: relationships
            .slice()
            .sort((a, b) => {
            const ak = `${a.from.entity}.${a.from.attribute}->${a.to.entity}.${a.to.attribute}`;
            const bk = `${b.from.entity}.${b.from.attribute}->${b.to.entity}.${b.to.attribute}`;
            return ak.localeCompare(bk);
        }),
        ...(enums.size > 0
            ? {
                enums: [...enums.entries()]
                    .sort((a, b) => a[0].localeCompare(b[0]))
                    .map(([name, values]) => ({ name, values })),
            }
            : {}),
    };
    return merged;
}
//# sourceMappingURL=merge.js.map