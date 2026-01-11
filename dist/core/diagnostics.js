"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DiagnosticsCollector = void 0;
class DiagnosticsCollector {
    entries = [];
    add(diagnostic) {
        this.entries.push(diagnostic);
    }
    hasErrors() {
        return this.entries.some((d) => d.level === "error");
    }
}
exports.DiagnosticsCollector = DiagnosticsCollector;
//# sourceMappingURL=diagnostics.js.map