"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toPascalCase = toPascalCase;
exports.toCamelCase = toCamelCase;
function toPascalCase(input) {
    const parts = input
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .split(/[^a-zA-Z0-9]+/)
        .filter(Boolean);
    return parts
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
        .join("");
}
function toCamelCase(input) {
    const pascal = toPascalCase(input);
    return pascal ? pascal.charAt(0).toLowerCase() + pascal.slice(1) : "";
}
//# sourceMappingURL=naming.js.map