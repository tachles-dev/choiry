export type QueryPlanKind = "FIND_BY_ID" | "FIND_MANY" | "COUNT" | "EXISTS" | "LIST_RECENT" | "COUNT_BY_STATUS" | "SUM_OVER_TIME" | "FIND_WITH_RELATION";
export interface QueryPlanParam {
    name: string;
    tsType: string;
    optional: boolean;
}
export interface QueryPlan {
    kind: QueryPlanKind;
    name: string;
    description: string;
    table: string;
    params: QueryPlanParam[];
    returnTsType: string;
    meta?: Record<string, string>;
}
//# sourceMappingURL=queryPlan.d.ts.map