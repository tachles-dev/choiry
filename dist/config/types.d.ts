export type QueryFormat = "kysely" | "prisma" | "raw-sql";
export type ExportStyle = "barrel" | "per-table";
export type ValidationMode = "ir-only" | "db-explain";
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
        maxLevel: number;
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
        maxLevel: number;
    };
}
export declare function defineConfig(config: ChoiryConfig): ChoiryConfig;
//# sourceMappingURL=types.d.ts.map