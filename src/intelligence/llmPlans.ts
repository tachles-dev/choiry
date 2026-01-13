import { z } from "zod";

import type { ChoirySchemaIR } from "../core/ir";
import type { QueryPlan } from "../core/queryPlan";
import type { ChoiryPlanLevel } from "../core/levels";

import { planKindLevel } from "../core/levels";

const queryPlanParamSchema = z
  .object({
    name: z.string().min(1),
    tsType: z.string().min(1),
    optional: z.boolean(),
  })
  .strict();

const queryPlanSchema = z
  .object({
    kind: z.enum([
      "FIND_BY_ID",
      "FIND_MANY",
      "COUNT",
      "EXISTS",
      "LIST_RECENT",
      "COUNT_BY_STATUS",
      "SUM_OVER_TIME",
      "FIND_WITH_RELATION",
    ]),
    name: z.string().min(1),
    description: z.string().min(1),
    table: z.string().min(1),
    params: z.array(queryPlanParamSchema),
    returnTsType: z.string().min(1),
    meta: z.record(z.string(), z.string()).optional(),
  })
  .strict();

const llmPlansFileSchema = z
  .object({
    version: z.literal(1),
    plans: z.array(queryPlanSchema),
  })
  .strict();

export type LlmPlansFile = z.infer<typeof llmPlansFileSchema>;

export function parseLlmPlansJson(text: string): LlmPlansFile {
  const parsed = JSON.parse(text) as unknown;
  return llmPlansFileSchema.parse(parsed);
}

export function validateLlmPlansForSchema(
  schema: ChoirySchemaIR,
  file: LlmPlansFile,
  options: { maxLevel: ChoiryPlanLevel }
): QueryPlan[] {
  const tableKeys = new Set([...schema.tables.keys()]);

  const seenNames = new Set<string>();
  const out: QueryPlan[] = [];

  for (const p of file.plans) {
    if (!tableKeys.has(p.table)) {
      throw new Error(`LLM plan references unknown table '${p.table}'.`);
    }

    const level = planKindLevel(p.kind);
    if (level > options.maxLevel) {
      // Strict: fail fast so the user fixes the prompt/output.
      throw new Error(`LLM plan '${p.name}' uses kind '${p.kind}' (level ${level}) above maxLevel=${options.maxLevel}.`);
    }

    if (seenNames.has(p.name)) {
      throw new Error(`Duplicate LLM plan name '${p.name}'. Names must be unique.`);
    }
    seenNames.add(p.name);

    // Light sanity checks: keep params in the canonical pattern.
    // Not enforcing TypeScript syntax here; generator compilation will.
    out.push(p as QueryPlan);
  }

  return out;
}

export function mergePlans(base: QueryPlan[], extra: QueryPlan[]): QueryPlan[] {
  const byKey = new Map<string, QueryPlan>();
  for (const p of base) byKey.set(`${p.table}:${p.name}`, p);

  for (const p of extra) {
    const key = `${p.table}:${p.name}`;
    if (byKey.has(key)) continue;
    byKey.set(key, p);
  }

  return [...byKey.values()].sort((a, b) => (a.table + ":" + a.name).localeCompare(b.table + ":" + b.name));
}
