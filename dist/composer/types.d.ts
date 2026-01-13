import type { ChoirySchemaIR } from "../core/ir";
import type { QueryPlan } from "../core/queryPlan";
import type { ChoiryPlanLevel } from "../core/levels";
export interface ComposeOptions {
    maxLevel: ChoiryPlanLevel;
    readOnly: boolean;
}
export interface ComposeResult {
    plans: QueryPlan[];
}
export type Composer = (schema: ChoirySchemaIR, options: ComposeOptions) => ComposeResult;
//# sourceMappingURL=types.d.ts.map