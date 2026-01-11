"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deriveFkRelations = deriveFkRelations;
function stableRelationName(kind, fromTable, fromCol, toTable, toCol) {
    return `${kind}:${fromTable}.${fromCol}->${toTable}.${toCol}`;
}
function isColumnUnique(table, column) {
    // primary key single-column
    if (table.primaryKey.length === 1 && table.primaryKey[0] === column)
        return true;
    // unique constraints with exactly that column
    return table.unique.some((u) => u.columns.length === 1 && u.columns[0] === column);
}
function deriveFkRelations(tables) {
    const relations = [];
    for (const [fromKey, fromTable] of tables.entries()) {
        for (const col of fromTable.columns) {
            if (!col.references)
                continue;
            const toTableName = col.references.table;
            const toCol = col.references.column;
            // Find referenced table by name (schema-agnostic MVP)
            const toTableEntry = [...tables.entries()].find(([, t]) => t.name === toTableName);
            if (!toTableEntry)
                continue;
            const [toKey, toTable] = toTableEntry;
            const oneToOne = isColumnUnique(fromTable, col.name);
            // Child -> Parent
            relations.push({
                name: stableRelationName(oneToOne ? "ONE_TO_ONE" : "MANY_TO_ONE", fromKey, col.name, toKey, toCol),
                type: oneToOne ? "ONE_TO_ONE" : "MANY_TO_ONE",
                from: { table: fromKey, column: col.name },
                to: { table: toKey, column: toCol },
            });
            // Parent -> Children (inverse)
            relations.push({
                name: stableRelationName(oneToOne ? "ONE_TO_ONE_INV" : "ONE_TO_MANY", toKey, toCol, fromKey, col.name),
                type: oneToOne ? "ONE_TO_ONE" : "ONE_TO_MANY",
                from: { table: toKey, column: toCol },
                to: { table: fromKey, column: col.name },
            });
        }
    }
    relations.sort((a, b) => a.name.localeCompare(b.name));
    return relations;
}
//# sourceMappingURL=relations.js.map