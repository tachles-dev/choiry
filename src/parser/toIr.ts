import type { DialectMapper } from "../core/dialects";
import type { DiagnosticsCollector } from "../core/diagnostics";
import { mapRawTypeToScalar } from "../core/mapType";
import type { ChoirySchemaIR, ColumnIR, TableIR } from "../core/ir";
import type { RawSchemaInput } from "./contract";

function tableKey(schema: string | undefined, name: string): string {
  return schema ? `${schema}.${name}` : name;
}

export interface ToIrOptions {
  dialect: DialectMapper;
  dialectName?: string;
  diagnostics?: DiagnosticsCollector;
}

export function toIR(input: RawSchemaInput, options: ToIrOptions): ChoirySchemaIR {
  const enumsMap = new Map<string, string[]>();
  for (const e of input.enums ?? []) {
    enumsMap.set(e.name, [...e.values]);
  }

  const tables = new Map<string, TableIR>();

  for (const entity of input.entities) {
    const cols: ColumnIR[] = entity.attributes.map((attr) => {
      // If it's a known enum, treat it as enum scalar.
      const enumValues = enumsMap.get(attr.type);
      if (enumValues) {
        return {
          name: attr.name,
          originalType: attr.type,
          scalarType: "enum",
          nullable: attr.nullable,
          hasDefault: attr.defaultValue !== undefined,
          semantic: "none",
          enumValues: [...enumValues],
        };
      }

      const ctx = options.diagnostics
        ? { diagnostics: options.diagnostics, entity: entity.name, attribute: attr.name }
        : { entity: entity.name, attribute: attr.name };

      const mapped = mapRawTypeToScalar(options.dialect, attr.type, ctx);

      return {
        name: attr.name,
        originalType: attr.type,
        scalarType: mapped.scalar,
        nullable: attr.nullable,
        hasDefault: attr.defaultValue !== undefined,
        semantic: "none",
      };
    });

    const key = tableKey(entity.schema, entity.name);
    tables.set(key, {
      name: entity.name,
      ...(entity.schema ? { schema: entity.schema } : {}),
      columns: cols,
      primaryKey: [...entity.primaryKey],
      unique: [...(entity.unique ?? [])].map((u) => ({ columns: [...u.columns] })),
    });
  }

  // Attach FK references to columns
  for (const rel of input.relationships) {
    const fromKey = tableKey(undefined, rel.from.entity);
    const table = tables.get(fromKey);
    if (!table) continue;

    const col = table.columns.find((c) => c.name === rel.from.attribute);
    if (!col) continue;

    col.references = {
      table: rel.to.entity,
      column: rel.to.attribute,
      ...(rel.onDelete ? { onDelete: rel.onDelete } : {}),
    };
  }

  return {
    dialect: options.dialectName ?? options.dialect.name,
    tables,
    relations: [],
    enums: enumsMap,
  };
}
