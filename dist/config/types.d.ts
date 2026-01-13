export type QueryFormat = "kysely" | "prisma" | "raw-sql";
export type ExportStyle = "barrel" | "per-table";
export type ValidationMode = "ir-only" | "db-explain";
import type { ChoiryPlanLevel } from "../core/levels";
export interface ChoiryConfig {
    schema: {
        source: "file";
        paths: string[];
        dialect: "auto" | "postgres" | "prisma";
    };
    watch: {
        enabled: boolean;
        debounceMs: number;
    };
    output: {
        dir: string;
        queryFormat: QueryFormat;
        exportStyle: ExportStyle;
    };
    questions: {
        /**
         * Generation complexity level.
         * - 0: point lookups only (findById/exists)
         * - 1: adds list/count queries
         * - 2: adds joins and aggregations
         */
        maxLevel: ChoiryPlanLevel;
        readOnly: boolean;
        multiHopJoins: boolean;
    };
    naming: {
        tableToType: "pascal";
        columnToProperty: "camel";
        functions: "camel";
    };
    validation: {
        mode: ValidationMode;
        connectionStringEnv: string;
    };
    intelligence: {
        enabled: boolean;
        provider: "openai" | "anthropic" | "local";
        /** Max level of LLM-proposed plans to accept/request (same 0/1/2 semantics as questions.maxLevel). */
        maxLevel: ChoiryPlanLevel;
        /** Optional path to an LLM-produced plans JSON file. When provided, plans are validated and merged into generation. */
        plansPath?: string;
        /** Optional maximum number of plans to request in exported prompts (used by `choiry llm:prompt`). */
        promptMaxPlans?: number;
    };
}
export declare function defineConfig(config: ChoiryConfig): ChoiryConfig;
//# sourceMappingURL=types.d.ts.map