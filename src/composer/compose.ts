import type { ChoirySchemaIR, ColumnIR, ScalarType, TableIR } from "../core/ir";
import type { QueryPlan, QueryPlanKind, QueryPlanParam } from "../core/queryPlan";
import { clampPlanLevel } from "../core/levels";
import { toCamelCase, toPascalCase } from "../utils/naming";

import type { ComposeOptions, ComposeResult } from "./types";

function scalarToTs(scalar: ScalarType): string {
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

function columnTsType(col: ColumnIR): string {
  const base = col.scalarType === "enum" ? "string" : scalarToTs(col.scalarType);
  return col.nullable ? `${base} | null` : base;
}

function stableSortPlans(plans: QueryPlan[]): QueryPlan[] {
  return [...plans].sort((a, b) => (a.table + ":" + a.name).localeCompare(b.table + ":" + b.name));
}

function rowTypeName(table: TableIR): string {
  return toPascalCase(table.name);
}

function buildPlan(
  kind: QueryPlanKind,
  name: string,
  description: string,
  tableKey: string,
  params: QueryPlanParam[],
  returnTsType: string,
  meta?: Record<string, string>
): QueryPlan {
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

function pkColumns(table: TableIR): ColumnIR[] {
  const pkSet = new Set(table.primaryKey);
  return table.columns.filter((c) => pkSet.has(c.name));
}

function hasSemantic(table: TableIR, semantic: string): boolean {
  return table.columns.some((c) => c.semantic === semantic);
}

function statusColumns(table: TableIR): ColumnIR[] {
  return table.columns.filter((c) => c.semantic === "status");
}

function currencyColumns(table: TableIR): ColumnIR[] {
  return table.columns.filter((c) => c.semantic === "currency");
}

function createdAtColumns(table: TableIR): ColumnIR[] {
  return table.columns.filter((c) => c.semantic === "created_at");
}

function findOneToManyRelations(
  schema: ChoirySchemaIR,
  parentTableKey: string
): Array<{ relationName: string; childTableKey: string; parentColumn: string; childFkColumn: string }> {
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

function tablePlanSet(schema: ChoirySchemaIR, tableKey: string, table: TableIR, options: ComposeOptions): QueryPlan[] {
  const plans: QueryPlan[] = [];
  const row = rowTypeName(table);
  const maxLevel = clampPlanLevel(options.maxLevel);

  // Level 0: point lookups (FIND_BY_ID, EXISTS)
  if (maxLevel >= 0 && table.primaryKey.length > 0) {
    const pk = pkColumns(table);
    const params: QueryPlanParam[] = pk.map((c) => ({ name: c.name, tsType: columnTsType(c), optional: false }));
    plans.push(
      buildPlan(
        "FIND_BY_ID",
        toCamelCase(`find_${row}_by_id`),
        `Find a ${row} by primary key.`,
        tableKey,
        [{ name: "params", tsType: `{ ${params.map((p) => `${p.name}: ${p.tsType}`).join("; ")} }`, optional: false }],
        `${row} | null`
      )
    );

    plans.push(
      buildPlan(
        "EXISTS",
        toCamelCase(`exists_${row}`),
        `Check whether a ${row} exists by primary key.`,
        tableKey,
        [{ name: "params", tsType: `{ ${params.map((p) => `${p.name}: ${p.tsType}`).join("; ")} }`, optional: false }],
        `boolean`
      )
    );
  }

  // Level 1: list + count
  if (maxLevel >= 1) {
    const scalarCols = table.columns.filter((c) => c.scalarType !== "json");
    const whereShape = scalarCols
      .map((c) => `${c.name}?: ${columnTsType(c)}`)
      .join("; ");

    plans.push(
      buildPlan(
        "FIND_MANY",
        toCamelCase(`find_${row}_many`),
        `Find many ${row} records with an optional scalar filter.`,
        tableKey,
        [
          {
            name: "params",
            tsType: `{ where?: { ${whereShape} }; limit?: number; offset?: number }`,
            optional: true,
          },
        ],
        `${row}[]`
      )
    );

    plans.push(
      buildPlan(
        "COUNT",
        toCamelCase(`count_${row}`),
        `Count ${row} records matching an optional scalar filter.`,
        tableKey,
        [
          {
            name: "params",
            tsType: `{ where?: { ${whereShape} } }`,
            optional: true,
          },
        ],
        `number`
      )
    );
  }

  // Level 1 optional: listRecent
  if (maxLevel >= 1 && hasSemantic(table, "created_at")) {
    plans.push(
      buildPlan(
        "LIST_RECENT",
        toCamelCase(`list_recent_${row}`),
        `List recent ${row} records ordered by created_at descending.`,
        tableKey,
        [{ name: "params", tsType: `{ limit?: number }`, optional: true }],
        `${row}[]`
      )
    );
  }

  // Level 2: countByStatus
  if (maxLevel >= 2) {
    const statuses = statusColumns(table);
    if (statuses.length > 0) {
      const statusCol = statuses[0]!;
      plans.push(
        buildPlan(
          "COUNT_BY_STATUS",
          toCamelCase(`count_${row}_by_status`),
          `Count ${row} records grouped by status.`,
          tableKey,
          [{ name: "params", tsType: `{}` , optional: true }],
          `Array<{ ${statusCol.name}: ${columnTsType(statusCol)}; count: number }>` ,
          { statusColumn: statusCol.name }
        )
      );
    }
  }

  // Level 2: sumCurrencyOverTime (requires currency + created_at)
  if (maxLevel >= 2) {
    const currencies = currencyColumns(table);
    const created = createdAtColumns(table);
    if (currencies.length > 0 && created.length > 0) {
      const amountCol = currencies[0]!;
      const timeCol = created[0]!;

      plans.push(
        buildPlan(
          "SUM_OVER_TIME",
          toCamelCase(`sum_${row}_currency_over_time`),
          `Sum currency over time for ${row} (grouped by month/week/day).`,
          tableKey,
          [
            {
              name: "params",
              tsType: `{ bucket?: "day" | "week" | "month" }`,
              optional: true,
            },
          ],
          `Array<{ bucket: string; sum: number }>` ,
          { amountColumn: amountCol.name, timeColumn: timeCol.name }
        )
      );
    }
  }

  // Level 2: findWith<Relation> for ONE_TO_MANY
  if (maxLevel >= 2 && table.primaryKey.length > 0) {
    for (const rel of findOneToManyRelations(schema, tableKey)) {
      const pk = pkColumns(table);
      const pkParams = pk.map((c) => `${c.name}: ${columnTsType(c)}`).join("; ");
      const childTable = schema.tables.get(rel.childTableKey);
      const childRow = childTable ? rowTypeName(childTable) : toPascalCase(rel.childTableKey);

      plans.push(
        buildPlan(
          "FIND_WITH_RELATION",
          toCamelCase(`find_${row}_with_${childRow}`),
          `Fetch a ${row} and its related ${childRow} records.`,
          tableKey,
          [{ name: "params", tsType: `{ ${pkParams} }`, optional: false }],
          `{ parent: ${row}; related: ${childRow}[] } | null`,
          {
            relation: rel.relationName,
            childTable: rel.childTableKey,
            parentPk: rel.parentColumn,
            childFk: rel.childFkColumn,
          }
        )
      );
    }
  }

  // readOnly enforced by construction (no writes emitted)
  void options.readOnly;

  return plans;
}

export function composeQuestions(schema: ChoirySchemaIR, options: ComposeOptions): ComposeResult {
  const plans: QueryPlan[] = [];

  for (const [tableKey, table] of [...schema.tables.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    plans.push(...tablePlanSet(schema, tableKey, table, options));
  }

  return { plans: stableSortPlans(plans) };
}
