import { Pool } from "pg";

import type { ChoirySchemaIR, ColumnIR, TableIR } from "../core/ir";
import type { Diagnostic } from "../core/diagnostics";
import type { QueryPlan } from "../core/queryPlan";

import type { ValidateIrOnlyResult, ValidationIssue } from "./validate";
import { validateIrOnly } from "./validate";

export interface ValidateDbExplainResult extends ValidateIrOnlyResult {
  explainedCount: number;
}

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function quoteTableKey(tableKey: string): string {
  const parts = tableKey.split(".").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1) return quoteIdent(parts[0]!);
  if (parts.length === 2) return `${quoteIdent(parts[0]!)}.${quoteIdent(parts[1]!)}`;
  // Fallback: quote whole key
  return quoteIdent(tableKey);
}

function scalarToPgCast(col: ColumnIR | undefined): string {
  switch (col?.scalarType) {
    case "uuid":
      return "uuid";
    case "integer":
      return "int4";
    case "float":
      return "numeric";
    case "boolean":
      return "boolean";
    case "datetime":
      return "timestamptz";
    default:
      return "text";
  }
}

function sampleValue(col: ColumnIR | undefined): unknown {
  switch (col?.scalarType) {
    case "uuid":
      return "00000000-0000-0000-0000-000000000000";
    case "integer":
      return 1;
    case "float":
      return 1.23;
    case "boolean":
      return true;
    case "datetime":
      return new Date("2020-01-01T00:00:00.000Z");
    default:
      return "x";
  }
}

function findColumn(table: TableIR, colName: string): ColumnIR | undefined {
  return table.columns.find((c) => c.name === colName);
}

export function buildExplainQueriesForPlan(
  schema: ChoirySchemaIR,
  plan: QueryPlan
): Array<{ sql: string; params: unknown[] }> {
  const table = schema.tables.get(plan.table);
  if (!table) return [];

  const sqlTable = quoteTableKey(plan.table);

  // Helper for PK WHERE clauses
  const pkCols = table.primaryKey;
  const pkWheres: string[] = [];
  const pkParams: unknown[] = [];

  for (const pk of pkCols) {
    const col = findColumn(table, pk);
    const idx = pkParams.length + 1;
    pkWheres.push(`${quoteIdent(pk)} = $${idx}::${scalarToPgCast(col)}`);
    pkParams.push(sampleValue(col));
  }

  const wherePk = pkWheres.length > 0 ? ` WHERE ${pkWheres.join(" AND ")}` : "";

  switch (plan.kind) {
    case "FIND_BY_ID":
      return pkCols.length > 0
        ? [{ sql: `SELECT * FROM ${sqlTable}${wherePk} LIMIT 1`, params: pkParams }]
        : [];

    case "EXISTS":
      return pkCols.length > 0
        ? [{ sql: `SELECT EXISTS(SELECT 1 FROM ${sqlTable}${wherePk}) AS exists`, params: pkParams }]
        : [];

    case "COUNT":
      return [{ sql: `SELECT COUNT(*)::bigint AS count FROM ${sqlTable}`, params: [] }];

    case "FIND_MANY":
      return [{ sql: `SELECT * FROM ${sqlTable} LIMIT 1`, params: [] }];

    case "LIST_RECENT": {
      const created = table.columns.find((c) => c.semantic === "created_at")?.name ?? "created_at";
      return [{ sql: `SELECT * FROM ${sqlTable} ORDER BY ${quoteIdent(created)} DESC LIMIT 1`, params: [] }];
    }

    case "COUNT_BY_STATUS": {
      const statusCol = plan.meta?.statusColumn ?? table.columns.find((c) => c.semantic === "status")?.name;
      if (!statusCol) return [];
      return [
        {
          sql: `SELECT ${quoteIdent(statusCol)}, COUNT(*)::bigint AS count FROM ${sqlTable} GROUP BY ${quoteIdent(
            statusCol
          )}`,
          params: [],
        },
      ];
    }

    case "SUM_OVER_TIME": {
      // Postgres-only; uses date_trunc
      const amountCol = plan.meta?.amountColumn;
      const timeCol = plan.meta?.timeColumn;
      if (!amountCol || !timeCol) return [];
      return [
        {
          sql: `SELECT date_trunc('month', ${quoteIdent(timeCol)}) AS bucket, sum(${quoteIdent(
            amountCol
          )}) AS sum FROM ${sqlTable} GROUP BY bucket ORDER BY bucket ASC`,
          params: [],
        },
      ];
    }

    case "FIND_WITH_RELATION": {
      const childTableKey = plan.meta?.childTable;
      const parentPk = plan.meta?.parentPk;
      const childFk = plan.meta?.childFk;
      if (!childTableKey || !parentPk || !childFk) return [];

      const childTable = schema.tables.get(childTableKey);
      if (!childTable) return [];

      const parentPkCol = findColumn(table, parentPk);
      const pkCast = scalarToPgCast(parentPkCol);
      const pkVal = sampleValue(parentPkCol);

      const parentSql = `SELECT * FROM ${sqlTable} WHERE ${quoteIdent(parentPk)} = $1::${pkCast} LIMIT 1`;
      const childSql = `SELECT * FROM ${quoteTableKey(childTableKey)} WHERE ${quoteIdent(childFk)} = $1::${pkCast} LIMIT 1`;

      return [
        { sql: parentSql, params: [pkVal] },
        { sql: childSql, params: [pkVal] },
      ];
    }
  }
}

function asIssue(level: "warn" | "error", code: string, message: string): ValidationIssue {
  return { level, code, message };
}

export async function validateDbExplainPostgres(
  schema: ChoirySchemaIR,
  plans: QueryPlan[],
  diagnostics: Diagnostic[],
  connectionString: string
): Promise<ValidateDbExplainResult> {
  const base = validateIrOnly(schema, plans, diagnostics);
  const errors = base.errors.slice();
  const warnings = base.warnings.slice();

  if (errors.length > 0) {
    return { ...base, explainedCount: 0 };
  }

  const pool = new Pool({ connectionString });

  let explainedCount = 0;

  try {
    const stablePlans = plans.slice().sort((a, b) => (a.kind + ":" + a.name).localeCompare(b.kind + ":" + b.name));

    for (const plan of stablePlans) {
      const qs = buildExplainQueriesForPlan(schema, plan);
      for (const q of qs) {
        // Enforce SELECT-only in explain mode too.
        const lower = q.sql.trim().toLowerCase();
        if (!lower.startsWith("select")) {
          errors.push(asIssue("error", "EXPLAIN_NON_SELECT", `Refusing to explain non-SELECT SQL for plan ${plan.name}`));
          continue;
        }

        try {
          await pool.query(`EXPLAIN ${q.sql}`, q.params);
          explainedCount++;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(asIssue("error", "EXPLAIN_FAILED", `EXPLAIN failed for plan ${plan.name}: ${msg}`));
        }
      }
    }
  } finally {
    await pool.end();
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    explainedCount,
  };
}
