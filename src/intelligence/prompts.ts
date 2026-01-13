import type { ChoirySchemaIR } from "../core/ir";
import type { QueryPlanKind } from "../core/queryPlan";
import type { ChoiryPlanLevel } from "../core/levels";

import { buildSchemaContext } from "./schemaContext";

export type LLMMessage = { role: "system" | "user"; content: string };

const allowedKinds: QueryPlanKind[] = [
  "FIND_BY_ID",
  "FIND_MANY",
  "COUNT",
  "EXISTS",
  "LIST_RECENT",
  "COUNT_BY_STATUS",
  "SUM_OVER_TIME",
  "FIND_WITH_RELATION",
];

export function buildLLMSystemPrompt(): string {
  return [
    "You are ChoiryPlanner, an expert data access designer.",
    "Your task: propose a set of SAFE, READ-ONLY query plans for the given SQL schema.",
    "These plans will be compiled into generated TypeScript functions by a code generator.",
    "",
    "Critical safety rules:",
    "- Only SELECT-style queries (no writes).",
    "- Avoid expensive full-table scans when possible; prefer filters on indexed/PK/FK fields.",
    "- Prefer small outputs: use limit/offset for list queries.",
    "- Never invent tables or columns.",
    "- Use ONLY the supported plan kinds listed below.",
    "",
    `SUPPORTED_KINDS: ${allowedKinds.join(", ")}`,
    "",
    "Output format:",
    "Return ONLY valid JSON (no Markdown).",
    "Top-level shape:",
    "{ \"version\": 1, \"plans\": QueryPlan[] }",
    "",
    "QueryPlan shape:",
    "{",
    "  \"kind\": <one of SUPPORTED_KINDS>,",
    "  \"name\": <camelCase function name>,",
    "  \"description\": <short human description>,",
    "  \"table\": <table name exactly as provided>,",
    "  \"params\": [{ \"name\": \"params\", \"tsType\": <TypeScript type literal>, \"optional\": true|false } ...],",
    "  \"returnTsType\": <TypeScript type>,",
    "  \"meta\": <optional object of string:string>"
      + " (use for extra info like relation names/columns)",
    "}",
    "",
    "Naming guidance:",
    "- Use stable, deterministic names. Prefer patterns like:",
    "  find<Table>Many, find<Table>ById, count<Table>, exists<Table>, listRecent<Table>,",
    "  count<Table>ByStatus, sum<Table>CurrencyOverTime, find<Table>With<Child>.",
    "",
    "Parameter guidance:",
    "- Keep to one param object named 'params' unless the function truly needs multiple inputs.",
    "- For FIND_MANY: params can be { where?: { <scalarFields>? }, limit?: number, offset?: number }.",
    "- For COUNT: params can be { where?: { <scalarFields>? } }.",
    "- For *BY_ID / EXISTS / FIND_WITH_RELATION: params should include the PK fields for the parent table.",
    "",
    "If unsure, generate fewer plans, but ensure they are correct and runnable.",
  ].join("\n");
}

export function buildLLMUserPrompt(schema: ChoirySchemaIR, options: { maxPlans?: number; maxLevel: ChoiryPlanLevel }): string {
  const maxPlans = options.maxPlans ?? 60;

  return [
    "Given the schema below, generate a useful set of query plans for analytics and product exploration.",
    `Constraints: maxPlans=${maxPlans}, maxLevel=${options.maxLevel}.`,
    "- Level 0 kinds: FIND_BY_ID, EXISTS.",
    "- Level 1 kinds: FIND_MANY, COUNT, LIST_RECENT.",
    "- Level 2 kinds: COUNT_BY_STATUS, SUM_OVER_TIME, FIND_WITH_RELATION.",
    "- Do not include kinds above maxLevel.",
    "",
    "SCHEMA:",
    buildSchemaContext(schema),
  ].join("\n");
}

export function buildLLMMessages(schema: ChoirySchemaIR, options: { maxPlans?: number; maxLevel: ChoiryPlanLevel }): LLMMessage[] {
  return [
    { role: "system", content: buildLLMSystemPrompt() },
    { role: "user", content: buildLLMUserPrompt(schema, options) },
  ];
}

export function renderLLMPromptMarkdown(schema: ChoirySchemaIR, options: { maxPlans?: number; maxLevel: ChoiryPlanLevel }): string {
  const messages = buildLLMMessages(schema, options);
  const sys = messages.find((m) => m.role === "system")?.content ?? "";
  const user = messages.find((m) => m.role === "user")?.content ?? "";

  return [
    "# Choiry LLM Planning Prompt",
    "",
    "Copy/paste the following into your LLM.",
    "",
    "## System",
    "```",
    sys,
    "```",
    "",
    "## User",
    "```",
    user,
    "```",
    "",
    "## Return format",
    "Return ONLY JSON (no Markdown).",
    "",
    "```json",
    "{",
    "  \"version\": 1,",
    "  \"plans\": []",
    "}",
    "```",
    "",
  ].join("\n");
}
