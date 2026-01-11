"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateIrOnly = validateIrOnly;
function push(out, issue) {
    out.push(issue);
}
function tableByKey(schema, tableKey) {
    return schema.tables.get(tableKey);
}
function hasColumn(table, columnName) {
    return table.columns.some((c) => c.name === columnName);
}
function validateIrOnly(schema, plans, diagnostics) {
    const errors = [];
    const warnings = [];
    // Surface adapter/dialect diagnostics
    for (const d of diagnostics) {
        const issue = {
            level: d.level === "info" ? "warn" : d.level,
            code: d.code,
            message: d.message,
            ...(d.meta ? { meta: d.meta } : {}),
        };
        if (d.level === "error")
            push(errors, issue);
        else
            push(warnings, issue);
    }
    // Schema integrity checks
    for (const [tableKey, table] of [...schema.tables.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        for (const col of table.columns) {
            if (col.scalarType === "unknown") {
                push(errors, {
                    level: "error",
                    code: "UNKNOWN_SCALAR_TYPE",
                    message: `Unknown scalar type for ${tableKey}.${col.name} (${col.originalType})`,
                });
            }
            if (col.references) {
                const targetEntry = [...schema.tables.entries()].find(([, t]) => t.name === col.references.table);
                if (!targetEntry) {
                    push(errors, {
                        level: "error",
                        code: "FK_TARGET_TABLE_MISSING",
                        message: `Foreign key target table not found for ${tableKey}.${col.name} -> ${col.references.table}.${col.references.column}`,
                    });
                    continue;
                }
                const [targetKey, targetTable] = targetEntry;
                if (!hasColumn(targetTable, col.references.column)) {
                    push(errors, {
                        level: "error",
                        code: "FK_TARGET_COLUMN_MISSING",
                        message: `Foreign key target column not found for ${tableKey}.${col.name} -> ${targetKey}.${col.references.column}`,
                    });
                }
            }
        }
        if (table.primaryKey.length === 0) {
            push(warnings, {
                level: "warn",
                code: "TABLE_HAS_NO_PRIMARY_KEY",
                message: `Table ${tableKey} has no primary key; some queries may be unavailable.`,
            });
        }
    }
    // Relation integrity checks
    for (const rel of schema.relations) {
        const fromTable = tableByKey(schema, rel.from.table);
        const toTable = tableByKey(schema, rel.to.table);
        if (!fromTable) {
            push(errors, {
                level: "error",
                code: "RELATION_FROM_TABLE_MISSING",
                message: `Relation ${rel.name} refers to missing from.table ${rel.from.table}`,
            });
            continue;
        }
        if (!toTable) {
            push(errors, {
                level: "error",
                code: "RELATION_TO_TABLE_MISSING",
                message: `Relation ${rel.name} refers to missing to.table ${rel.to.table}`,
            });
            continue;
        }
        if (!hasColumn(fromTable, rel.from.column)) {
            push(errors, {
                level: "error",
                code: "RELATION_FROM_COLUMN_MISSING",
                message: `Relation ${rel.name} refers to missing from.column ${rel.from.table}.${rel.from.column}`,
            });
        }
        if (!hasColumn(toTable, rel.to.column)) {
            push(errors, {
                level: "error",
                code: "RELATION_TO_COLUMN_MISSING",
                message: `Relation ${rel.name} refers to missing to.column ${rel.to.table}.${rel.to.column}`,
            });
        }
    }
    // Plan integrity checks
    const nameSet = new Set();
    for (const p of plans) {
        if (!schema.tables.has(p.table)) {
            push(errors, {
                level: "error",
                code: "PLAN_TABLE_MISSING",
                message: `Plan ${p.name} refers to missing table ${p.table}`,
            });
        }
        if (nameSet.has(p.name)) {
            push(errors, {
                level: "error",
                code: "DUPLICATE_PLAN_NAME",
                message: `Duplicate plan name detected: ${p.name}`,
            });
        }
        nameSet.add(p.name);
    }
    return {
        ok: errors.length === 0,
        errors,
        warnings,
    };
}
//# sourceMappingURL=validate.js.map