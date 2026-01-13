import type { ChoirySchemaIR, ColumnIR, TableIR } from "../core/ir";

function colLine(col: ColumnIR): string {
  const parts: string[] = [];
  parts.push(col.name);
  parts.push(`${col.scalarType}${col.nullable ? "?" : ""}`);
  if (col.semantic && col.semantic !== "none") parts.push(`semantic=${col.semantic}`);
  if (col.references) parts.push(`fk=${col.references.table}.${col.references.column}`);
  if (col.enumValues && col.enumValues.length) parts.push(`enum=[${col.enumValues.join(", ")}]`);
  return parts.join(" | ");
}

function tableBlock(tableKey: string, table: TableIR): string {
  const lines: string[] = [];
  lines.push(`TABLE ${tableKey}`);
  if (table.primaryKey.length) lines.push(`  PK: (${table.primaryKey.join(", ")})`);
  for (const u of table.unique) lines.push(`  UNIQUE: (${u.columns.join(", ")})`);
  lines.push("  COLUMNS:");
  for (const c of table.columns) lines.push(`    - ${colLine(c)}`);
  return lines.join("\n");
}

function relationsBlock(schema: ChoirySchemaIR): string {
  const lines: string[] = [];
  lines.push("RELATIONS:");
  if (!schema.relations.length) {
    lines.push("  (none)");
    return lines.join("\n");
  }

  for (const r of [...schema.relations].sort((a, b) => a.name.localeCompare(b.name))) {
    const through = r.through ? ` through=${r.through}` : "";
    lines.push(
      `  - ${r.name}: ${r.type} ${r.from.table}.${r.from.column} -> ${r.to.table}.${r.to.column}${through}`
    );
  }
  return lines.join("\n");
}

export function buildSchemaContext(schema: ChoirySchemaIR): string {
  const lines: string[] = [];

  lines.push(`DIALECT: ${schema.dialect}`);
  lines.push("");

  const tables = [...schema.tables.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  lines.push(`TABLE_COUNT: ${tables.length}`);
  lines.push("");

  for (const [key, table] of tables) {
    lines.push(tableBlock(key, table));
    lines.push("");
  }

  lines.push(relationsBlock(schema));
  lines.push("");

  if (schema.enums.size) {
    lines.push("ENUMS:");
    for (const [name, values] of [...schema.enums.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      lines.push(`  - ${name}: [${values.join(", ")}]`);
    }
  }

  return lines.join("\n").trimEnd();
}
