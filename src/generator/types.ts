import type { ColumnIR, TableIR } from "../core/ir";
import { toPascalCase } from "../utils/naming";

export function rowTypeName(table: TableIR): string {
  return toPascalCase(table.name);
}

export function columnTsType(col: ColumnIR): string {
  const base = (() => {
    switch (col.scalarType) {
      case "string":
      case "uuid":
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
      case "enum":
        // Use the original enum name (adapter-provided) if present.
        return col.originalType;
    }
  })();

  return col.nullable ? `${base} | null` : base;
}

export function kyselyTableKey(tableKey: string, table: TableIR): string {
  // For MVP: use the IR map key (stable) as both DB key and SQL table name.
  // Future: configurable naming + schema-aware mapping.
  void table;
  return tableKey;
}
