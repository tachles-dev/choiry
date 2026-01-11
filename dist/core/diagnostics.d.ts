export type DiagnosticLevel = "info" | "warn" | "error";
export interface Diagnostic {
    level: DiagnosticLevel;
    code: string;
    message: string;
    meta?: Record<string, string>;
}
export declare class DiagnosticsCollector {
    readonly entries: Diagnostic[];
    add(diagnostic: Diagnostic): void;
    hasErrors(): boolean;
}
//# sourceMappingURL=diagnostics.d.ts.map