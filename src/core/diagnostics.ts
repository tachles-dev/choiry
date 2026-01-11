export type DiagnosticLevel = "info" | "warn" | "error";

export interface Diagnostic {
  level: DiagnosticLevel;
  code: string;
  message: string;
  meta?: Record<string, string>;
}

export class DiagnosticsCollector {
  readonly entries: Diagnostic[] = [];

  add(diagnostic: Diagnostic): void {
    this.entries.push(diagnostic);
  }

  hasErrors(): boolean {
    return this.entries.some((d) => d.level === "error");
  }
}
