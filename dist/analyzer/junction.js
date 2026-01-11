"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.detectManyToMany = detectManyToMany;
function isCompositeKeyMatch(table, columns) {
    const set = new Set(columns);
    const pkMatch = table.primaryKey.length === columns.length && table.primaryKey.every((c) => set.has(c));
    if (pkMatch)
        return true;
    return table.unique.some((u) => u.columns.length === columns.length && u.columns.every((c) => set.has(c)));
}
function detectManyToMany(tables, fkRelations, options = { maxExtraColumns: 0 }) {
    const byTable = new Map();
    for (const r of fkRelations) {
        if (r.type !== "MANY_TO_ONE" && r.type !== "ONE_TO_ONE")
            continue;
        const list = byTable.get(r.from.table) ?? [];
        list.push({ fromCol: r.from.column, toTable: r.to.table, toCol: r.to.column });
        byTable.set(r.from.table, list);
    }
    const manyToMany = [];
    for (const [tableKey, fks] of byTable.entries()) {
        if (fks.length !== 2)
            continue;
        const [a, b] = fks;
        if (!a || !b)
            continue;
        if (a.toTable === b.toTable)
            continue; // must link two different tables
        const table = tables.get(tableKey);
        if (!table)
            continue;
        // Junction must have PK/unique that includes both FK columns
        const fkCols = [a.fromCol, b.fromCol];
        if (!isCompositeKeyMatch(table, fkCols))
            continue;
        // "Meaningful" columns threshold: extra columns beyond the two FK columns and PK columns
        const fkSet = new Set(fkCols);
        const extra = table.columns.filter((c) => !fkSet.has(c.name));
        if (extra.length > options.maxExtraColumns)
            continue;
        manyToMany.push({
            name: `MANY_TO_MANY:${a.toTable}<->${b.toTable}:through:${tableKey}`,
            type: "MANY_TO_MANY",
            from: { table: a.toTable, column: a.toCol },
            to: { table: b.toTable, column: b.toCol },
            through: tableKey,
        });
    }
    manyToMany.sort((x, y) => x.name.localeCompare(y.name));
    return manyToMany;
}
//# sourceMappingURL=junction.js.map