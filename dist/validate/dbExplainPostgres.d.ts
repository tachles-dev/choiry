import type { ChoirySchemaIR } from "../core/ir";
import type { Diagnostic } from "../core/diagnostics";
import type { QueryPlan } from "../core/queryPlan";
import type { ValidateIrOnlyResult } from "./validate";
export interface ValidateDbExplainResult extends ValidateIrOnlyResult {
    explainedCount: number;
}
export declare function buildExplainQueriesForPlan(schema: ChoirySchemaIR, plan: QueryPlan): Array<{
    sql: string;
    params: unknown[];
}>;
export declare function validateDbExplainPostgres(schema: ChoirySchemaIR, plans: QueryPlan[], diagnostics: Diagnostic[], connectionString: string): Promise<ValidateDbExplainResult>;
//# sourceMappingURL=dbExplainPostgres.d.ts.map