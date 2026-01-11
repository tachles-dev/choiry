import { readFile } from "node:fs/promises";
import path from "node:path";

import type { SchemaAdapter } from "../adapter";
import type {
  RawAttribute,
  RawEntity,
  RawEnum,
  RawRelationship,
  RawSchemaInput,
} from "../contract";

import { expandPaths } from "../../utils/expandPaths";

interface ParsedField {
  name: string;
  type: string;
  nullable: boolean;
  defaultValue?: string;
  isId: boolean;
  isUnique: boolean;
  relation?: {
    fields: string[];
    references: string[];
    onDelete?: "CASCADE" | "SET_NULL" | "RESTRICT" | "NO_ACTION";
  };
}

function stripInlineComment(line: string): string {
  const idx = line.indexOf("//");
  return idx >= 0 ? line.slice(0, idx).trim() : line.trim();
}

function parseModelBlock(lines: string[]): {
  entity: RawEntity;
  relationships: RawRelationship[];
} {
  // First line: model Name {
  const header = lines[0] ?? "";
  const m = /^model\s+(\w+)\s*\{\s*$/.exec(header);
  if (!m) throw new Error(`Invalid model header: '${header}'`);
  const name = m[1]!;

  const fields: ParsedField[] = [];
  const modelLevelUnique: Array<{ columns: string[] }> = [];
  let modelLevelPk: string[] | undefined;

  for (let i = 1; i < lines.length - 1; i++) {
    const raw = stripInlineComment(lines[i] ?? "");
    if (!raw) continue;

    // model-level attributes like @@unique([a,b]) or @@id([a,b])
    if (raw.startsWith("@@")) {
      const uniqueMatch = /^@@unique\(\s*\[([^\]]+)\]/.exec(raw);
      if (uniqueMatch) {
        const cols = uniqueMatch[1]!
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (cols.length > 0) modelLevelUnique.push({ columns: cols });
        continue;
      }

      const idMatch = /^@@id\(\s*\[([^\]]+)\]/.exec(raw);
      if (idMatch) {
        const cols = idMatch[1]!
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (cols.length > 0) modelLevelPk = cols;
        continue;
      }

      continue;
    }

    // field: name Type? @id @default(...) @unique @relation(...)
    const parts = raw.split(/\s+/);
    if (parts.length < 2) continue;
    const fieldName = parts[0]!;
    const typeToken = parts[1]!;

    const nullable = typeToken.endsWith("?");
    const baseType = nullable ? typeToken.slice(0, -1) : typeToken;

    // Skip list relation fields (Order[])
    if (baseType.endsWith("[]")) continue;

    const attrs = raw.slice(raw.indexOf(typeToken) + typeToken.length).trim();

    const isId = /(^|\s)@id(\s|$)/.test(attrs);
    const isUnique = /(^|\s)@unique(\s|$)/.test(attrs);

    const defaultMatch = /@default\(([^)]+)\)/.exec(attrs);
    const defaultValue = defaultMatch ? defaultMatch[1]!.trim() : undefined;

    // Parse @relation(fields: [a], references: [id], onDelete: Cascade)
    let relation: ParsedField["relation"] | undefined;
    const relationMatch = /@relation\(([^)]*)\)/.exec(attrs);
    if (relationMatch) {
      const inside = relationMatch[1] ?? "";

      const fieldsMatch = /fields\s*:\s*\[([^\]]+)\]/.exec(inside);
      const refsMatch = /references\s*:\s*\[([^\]]+)\]/.exec(inside);

      if (fieldsMatch && refsMatch) {
        const fieldsList = fieldsMatch[1]!
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const refsList = refsMatch[1]!
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        const onDeleteMatch = /onDelete\s*:\s*(\w+)/.exec(inside);
        const od = onDeleteMatch?.[1];
        const onDelete =
          od === "Cascade"
            ? "CASCADE"
            : od === "SetNull"
              ? "SET_NULL"
              : od === "Restrict"
                ? "RESTRICT"
                : od === "NoAction"
                  ? "NO_ACTION"
                  : undefined;

        relation = {
          fields: fieldsList,
          references: refsList,
          ...(onDelete ? { onDelete } : {}),
        };
      }
    }

    fields.push({
      name: fieldName,
      type: baseType,
      nullable,
      ...(defaultValue ? { defaultValue } : {}),
      isId,
      isUnique,
      ...(relation ? { relation } : {}),
    });
  }

  const primaryKey =
    modelLevelPk ?? fields.filter((f) => f.isId).map((f) => f.name);

  const unique: Array<{ columns: string[] }> = [
    ...modelLevelUnique,
    ...fields
      .filter((f) => f.isUnique)
      .map((f) => ({ columns: [f.name] })),
  ];

  // Only emit actual DB columns as attributes.
  // In Prisma, relation object fields look like:
  //   user User @relation(fields: [userId], references: [id])
  // They are not DB columns; the FK scalar field(s) are.
  const attributes: RawAttribute[] = fields
    .filter((f) => {
      if (!f.relation) return true;
      // If this field name is *not* one of the FK scalar fields, it's a relation object field.
      return f.relation.fields.includes(f.name);
    })
    .map((f) => ({
      name: f.name,
      type: f.type,
      nullable: f.nullable,
      ...(f.defaultValue !== undefined ? { defaultValue: f.defaultValue } : {}),
    }));

  // Relationships are encoded on the relation field (e.g. user User @relation(...))
  // We translate to FK edges from the model fields -> referenced model/columns.
  const relationships: RawRelationship[] = [];

  for (const field of fields) {
    if (!field.relation) continue;

    // The relation field type is the target entity
    const toEntity = field.type;

    // Map each FK field to corresponding reference column
    const pairs = field.relation.fields.map((fkField, idx) => {
      const ref = field.relation!.references[idx];
      return ref ? { fkField, ref } : undefined;
    });

    for (const pair of pairs) {
      if (!pair) continue;
      relationships.push({
        from: { entity: name, attribute: pair.fkField },
        to: { entity: toEntity, attribute: pair.ref },
        ...(field.relation.onDelete ? { onDelete: field.relation.onDelete } : {}),
      });
    }
  }

  const entity: RawEntity = {
    name,
    attributes,
    primaryKey,
    ...(unique.length > 0 ? { unique } : {}),
  };

  return { entity, relationships };
}

function parseEnumBlock(lines: string[]): RawEnum {
  const header = lines[0] ?? "";
  const m = /^enum\s+(\w+)\s*\{\s*$/.exec(header);
  if (!m) throw new Error(`Invalid enum header: '${header}'`);
  const name = m[1]!;

  const values: string[] = [];
  for (let i = 1; i < lines.length - 1; i++) {
    const raw = stripInlineComment(lines[i] ?? "");
    if (!raw) continue;
    // Enum value is first token on the line
    const token = raw.split(/\s+/)[0];
    if (token) values.push(token);
  }

  return { name, values };
}

function splitBlocks(text: string): string[][] {
  const lines = text.split(/\r?\n/);
  const blocks: string[][] = [];

  let current: string[] = [];
  let depth = 0;

  for (const line of lines) {
    const trimmed = stripInlineComment(line);
    if (!trimmed && depth === 0) continue;

    // detect opening of a model/enum block at depth 0
    if (depth === 0 && (/^model\s+\w+\s*\{\s*$/.test(trimmed) || /^enum\s+\w+\s*\{\s*$/.test(trimmed))) {
      current = [trimmed];
      depth = 1;
      continue;
    }

    if (depth > 0) {
      current.push(trimmed);
      if (trimmed.includes("{")) depth++;
      if (trimmed.includes("}")) depth--;
      if (depth === 0) {
        blocks.push(current);
        current = [];
      }
    }
  }

  return blocks;
}

export const prismaAdapter: SchemaAdapter = {
  name: "prisma",
  filePatterns: ["**/*.prisma"],

  async parse(paths: string[]): Promise<RawSchemaInput> {
    if (paths.length === 0) {
      throw new Error("Prisma adapter parse() requires at least one schema path.");
    }

    const expanded = await expandPaths(paths);
    if (expanded.length === 0) {
      throw new Error(`Prisma adapter parse() found no matching files for: ${paths.join(", ")}`);
    }

    // For MVP: parse first schema.prisma found.
    const prismaPath =
      expanded.find((p) => p.toLowerCase().endsWith("schema.prisma")) ?? expanded[0]!;

    const abs = path.resolve(process.cwd(), prismaPath);
    const text = await readFile(abs, "utf8");

    const blocks = splitBlocks(text);

    const entities: RawEntity[] = [];
    const relationships: RawRelationship[] = [];
    const enums: RawEnum[] = [];

    for (const block of blocks) {
      const first = block[0] ?? "";
      if (first.startsWith("model ")) {
        const { entity, relationships: rels } = parseModelBlock(block);
        entities.push(entity);
        relationships.push(...rels);
      } else if (first.startsWith("enum ")) {
        enums.push(parseEnumBlock(block));
      }
    }

    // Deterministic ordering
    entities.sort((a, b) => a.name.localeCompare(b.name));
    relationships.sort((a, b) => {
      const ak = `${a.from.entity}.${a.from.attribute}->${a.to.entity}.${a.to.attribute}`;
      const bk = `${b.from.entity}.${b.from.attribute}->${b.to.entity}.${b.to.attribute}`;
      return ak.localeCompare(bk);
    });
    enums.sort((a, b) => a.name.localeCompare(b.name));

    return {
      entities,
      relationships,
      ...(enums.length > 0 ? { enums } : {}),
    };
  },
};
