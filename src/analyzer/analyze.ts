import type { ChoirySchemaIR } from "../core/ir";

import { applySemanticTags } from "./semantic";
import { deriveFkRelations } from "./relations";
import { detectManyToMany } from "./junction";

export interface AnalyzeOptions {
  junction?: {
    maxExtraColumns: number;
  };
}

export function analyzeSchema(ir: ChoirySchemaIR, options: AnalyzeOptions = {}): ChoirySchemaIR {
  const tables = new Map(
    [...ir.tables.entries()].map(([k, t]) => [k, applySemanticTags(t)] as const)
  );

  const fkRelations = deriveFkRelations(tables);
  const m2m = detectManyToMany(tables, fkRelations, {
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
