import type { QueryPlanKind } from "./queryPlan";

/**
 * Choiry generation level.
 *
 * - Level 0: point lookups only (fast, OLTP-safe)
 * - Level 1: adds list + count style queries
 * - Level 2: adds joins and aggregations
 */
export type ChoiryPlanLevel = 0 | 1 | 2;

export function clampPlanLevel(level: number): ChoiryPlanLevel {
  if (level <= 0) return 0;
  if (level >= 2) return 2;
  return 1;
}

export function planKindLevel(kind: QueryPlanKind): ChoiryPlanLevel {
  switch (kind) {
    case "FIND_BY_ID":
    case "EXISTS":
      return 0;

    case "FIND_MANY":
    case "COUNT":
    case "LIST_RECENT":
      return 1;

    case "COUNT_BY_STATUS":
    case "SUM_OVER_TIME":
    case "FIND_WITH_RELATION":
      return 2;
  }
}

export function isPlanKindAllowed(kind: QueryPlanKind, maxLevel: number): boolean {
  return planKindLevel(kind) <= clampPlanLevel(maxLevel);
}
