import type { ChoiryConfig } from "./types";
export interface LoadConfigOptions {
    configPath?: string;
    cwd?: string;
}
export declare function loadConfig(options?: LoadConfigOptions): Promise<{
    config: ChoiryConfig;
    resolvedPath: string;
}>;
//# sourceMappingURL=loader.d.ts.map