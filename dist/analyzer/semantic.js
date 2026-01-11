"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.applySemanticTags = applySemanticTags;
function normalizeName(name) {
    // lower + convert camelCase to snake_case-ish for matching
    const withUnderscore = name.replace(/([a-z0-9])([A-Z])/g, "$1_$2");
    return withUnderscore.toLowerCase();
}
function tagByName(normalized) {
    if (normalized === "created_at" || normalized === "createdat")
        return "created_at";
    if (normalized === "updated_at" || normalized === "updatedat")
        return "updated_at";
    if (normalized === "deleted_at" || normalized === "deletedat")
        return "deleted_at";
    if (normalized === "email" || normalized.endsWith("_email"))
        return "email";
    // Common currency/money signals
    if (/(amount|total|price|cost|revenue|tax|mrr|arr|currency)/.test(normalized)) {
        return "currency";
    }
    if (/(status|state|type|category|role)/.test(normalized))
        return "status";
    if (/(qty|quantity|count)/.test(normalized))
        return "quantity";
    if (/(percent|percentage|pct)/.test(normalized))
        return "percentage";
    return "none";
}
function applySemanticTags(table) {
    const pk = new Set(table.primaryKey);
    const updatedColumns = table.columns.map((c) => {
        if (pk.has(c.name))
            return { ...c, semantic: "pk" };
        if (c.references)
            return { ...c, semantic: "fk" };
        const inferred = tagByName(normalizeName(c.name));
        return { ...c, semantic: inferred };
    });
    return { ...table, columns: updatedColumns };
}
//# sourceMappingURL=semantic.js.map