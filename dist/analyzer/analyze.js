"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyzeSchema = analyzeSchema;
const semantic_1 = require("./semantic");
const relations_1 = require("./relations");
const junction_1 = require("./junction");
function analyzeSchema(ir, options = {}) {
    const tables = new Map([...ir.tables.entries()].map(([k, t]) => [k, (0, semantic_1.applySemanticTags)(t)]));
    const fkRelations = (0, relations_1.deriveFkRelations)(tables);
    const m2m = (0, junction_1.detectManyToMany)(tables, fkRelations, {
        maxExtraColumns: options.junction?.maxExtraColumns ?? 0,
    });
    // keep existing relations (if any) last, but deterministic
    const relations = [...fkRelations, ...m2m].sort((a, b) => a.name.localeCompare(b.name));
    return {
        ...ir,
        tables,
        relations,
    };
}
//# sourceMappingURL=analyze.js.map