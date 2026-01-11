import type { ChoirySchemaIR } from "../core/ir";
import type { QueryPlan } from "../core/queryPlan";
export interface ComposeOptions {
    maxLevel: number;
    readOnly: boolean;
}
export interface ComposeResult {
    plans: QueryPlan[];
}
export type Composer = (schema: ChoirySchemaIR, options: ComposeOptions) => ComposeResult;
//# sourceMappingURL=types.d.ts.map