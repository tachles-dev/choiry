import type { ScalarType } from "../ir";
import type { DialectMapper } from "./types";

const scalarToTs: Record<ScalarType, string> = {
  string: "string",
  integer: "number",
  float: "number",
  boolean: "boolean",
  datetime: "Date",
  json: "unknown",
  uuid: "string",
  enum: "string",
  unknown: "unknown",
};

// Prisma schema language scalar types (explicit mapping)
const normalizedToScalar: Record<string, ScalarType> = {
  String: "string",
  Int: "integer",
  BigInt: "integer",
  Float: "float",
  Decimal: "float",
  Boolean: "boolean",
  DateTime: "datetime",
  Json: "json",
  Bytes: "unknown",
};

export const prismaDialect: DialectMapper = {
  name: "prisma",

  normalize(rawType: string): string {
    // Prisma decorations: optional marker '?', list '[]'
    // Keep case (Prisma types are case-sensitive)
    const trimmed = rawType.trim();
    const withoutOptional = trimmed.endsWith("?") ? trimmed.slice(0, -1) : trimmed;
    const withoutList = withoutOptional.endsWith("[]")
      ? withoutOptional.slice(0, -2)
      : withoutOptional;
    return withoutList.trim();
  },

  toScalar(normalized: string): ScalarType {
    // unknown: could be model reference or enum; adapter/analyzer can refine later
    return normalizedToScalar[normalized] ?? "unknown";
  },

  toTypeScript(scalar: ScalarType): string {
    return scalarToTs[scalar];
  },
};
