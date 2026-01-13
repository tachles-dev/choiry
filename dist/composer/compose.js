"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.composeQuestions = composeQuestions;
const levels_1 = require("../core/levels");
const naming_1 = require("../utils/naming");
function scalarToTs(scalar) {
    switch (scalar) {
        case "string":
        case "uuid":
        case "enum":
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
    }
}
function columnTsType(col) {
    const base = col.scalarType === "enum" ? "string" : scalarToTs(col.scalarType);
    return col.nullable ? `${base} | null` : base;
}
function stableSortPlans(plans) {
    return [...plans].sort((a, b) => (a.table + ":" + a.name).localeCompare(b.table + ":" + b.name));
}
function rowTypeName(table) {
    return (0, naming_1.toPascalCase)(table.name);
}
function buildPlan(kind, name, description, tableKey, params, returnTsType, meta) {
    return {
        kind,
        name,
        description,
        table: tableKey,
        params,
        returnTsType,
        ...(meta ? { meta } : {}),
    };
}
function pkColumns(table) {
    const pkSet = new Set(table.primaryKey);
    return table.columns.filter((c) => pkSet.has(c.name));
}
function hasSemantic(table, semantic) {
    return table.columns.some((c) => c.semantic === semantic);
}
function statusColumns(table) {
    return table.columns.filter((c) => c.semantic === "status");
}
function currencyColumns(table) {
    return table.columns.filter((c) => c.semantic === "currency");
}
function createdAtColumns(table) {
    return table.columns.filter((c) => c.semantic === "created_at");
}
function findOneToManyRelations(schema, parentTableKey) {
    return schema.relations
        .filter((r) => r.type === "ONE_TO_MANY" && r.from.table === parentTableKey)
        .map((r) => ({
        relationName: r.name,
        childTableKey: r.to.table,
        parentColumn: r.from.column,
        childFkColumn: r.to.column,
    }))
        .sort((a, b) => a.relationName.localeCompare(b.relationName));
}
function tablePlanSet(schema, tableKey, table, options) {
    const plans = [];
    const row = rowTypeName(table);
    const maxLevel = (0, levels_1.clampPlanLevel)(options.maxLevel);
    // Level 0: point lookups (FIND_BY_ID, EXISTS)
    if (maxLevel >= 0 && table.primaryKey.length > 0) {
        const pk = pkColumns(table);
        const params = pk.map((c) => ({ name: c.name, tsType: columnTsType(c), optional: false }));
        plans.push(buildPlan("FIND_BY_ID", (0, naming_1.toCamelCase)(`find_${row}_by_id`), `Find a ${row} by primary key.`, tableKey, [{ name: "params", tsType: `{ ${params.map((p) => `${p.name}: ${p.tsType}`).join("; ")} }`, optional: false }], `${row} | null`));
        plans.push(buildPlan("EXISTS", (0, naming_1.toCamelCase)(`exists_${row}`), `Check whether a ${row} exists by primary key.`, tableKey, [{ name: "params", tsType: `{ ${params.map((p) => `${p.name}: ${p.tsType}`).join("; ")} }`, optional: false }], `boolean`));
    }
    // Level 1: list + count
    if (maxLevel >= 1) {
        const scalarCols = table.columns.filter((c) => c.scalarType !== "json");
        const whereShape = scalarCols
            .map((c) => `${c.name}?: ${columnTsType(c)}`)
            .join("; ");
        plans.push(buildPlan("FIND_MANY", (0, naming_1.toCamelCase)(`find_${row}_many`), `Find many ${row} records with an optional scalar filter.`, tableKey, [
            {
                name: "params",
                tsType: `{ where?: { ${whereShape} }; limit?: number; offset?: number }`,
                optional: true,
            },
        ], `${row}[]`));
        plans.push(buildPlan("COUNT", (0, naming_1.toCamelCase)(`count_${row}`), `Count ${row} records matching an optional scalar filter.`, tableKey, [
            {
                name: "params",
                tsType: `{ where?: { ${whereShape} } }`,
                optional: true,
            },
        ], `number`));
    }
    // Level 1 optional: listRecent
    if (maxLevel >= 1 && hasSemantic(table, "created_at")) {
        plans.push(buildPlan("LIST_RECENT", (0, naming_1.toCamelCase)(`list_recent_${row}`), `List recent ${row} records ordered by created_at descending.`, tableKey, [{ name: "params", tsType: `{ limit?: number }`, optional: true }], `${row}[]`));
    }
    // Level 2: countByStatus
    if (maxLevel >= 2) {
        const statuses = statusColumns(table);
        if (statuses.length > 0) {
            const statusCol = statuses[0];
            plans.push(buildPlan("COUNT_BY_STATUS", (0, naming_1.toCamelCase)(`count_${row}_by_status`), `Count ${row} records grouped by status.`, tableKey, [{ name: "params", tsType: `{}`, optional: true }], `Array<{ ${statusCol.name}: ${columnTsType(statusCol)}; count: number }>`, { statusColumn: statusCol.name }));
        }
    }
    // Level 2: sumCurrencyOverTime (requires currency + created_at)
    if (maxLevel >= 2) {
        const currencies = currencyColumns(table);
        const created = createdAtColumns(table);
        if (currencies.length > 0 && created.length > 0) {
            const amountCol = currencies[0];
            const timeCol = created[0];
            plans.push(buildPlan("SUM_OVER_TIME", (0, naming_1.toCamelCase)(`sum_${row}_currency_over_time`), `Sum currency over time for ${row} (grouped by month/week/day).`, tableKey, [
                {
                    name: "params",
                    tsType: `{ bucket?: "day" | "week" | "month" }`,
                    optional: true,
                },
            ], `Array<{ bucket: string; sum: number }>`, { amountColumn: amountCol.name, timeColumn: timeCol.name }));
        }
    }
    // Level 2: findWith<Relation> for ONE_TO_MANY
    if (maxLevel >= 2 && table.primaryKey.length > 0) {
        for (const rel of findOneToManyRelations(schema, tableKey)) {
            const pk = pkColumns(table);
            const pkParams = pk.map((c) => `${c.name}: ${columnTsType(c)}`).join("; ");
            const childTable = schema.tables.get(rel.childTableKey);
            const childRow = childTable ? rowTypeName(childTable) : (0, naming_1.toPascalCase)(rel.childTableKey);
            plans.push(buildPlan("FIND_WITH_RELATION", (0, naming_1.toCamelCase)(`find_${row}_with_${childRow}`), `Fetch a ${row} and its related ${childRow} records.`, tableKey, [{ name: "params", tsType: `{ ${pkParams} }`, optional: false }], `{ parent: ${row}; related: ${childRow}[] } | null`, {
                relation: rel.relationName,
                childTable: rel.childTableKey,
                parentPk: rel.parentColumn,
                childFk: rel.childFkColumn,
            }));
        }
    }
    // readOnly enforced by construction (no writes emitted)
    void options.readOnly;
    return plans;
}
function composeQuestions(schema, options) {
    const plans = [];
    for (const [tableKey, table] of [...schema.tables.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        plans.push(...tablePlanSet(schema, tableKey, table, options));
    }
    return { plans: stableSortPlans(plans) };
}
//# sourceMappingURL=compose.js.map