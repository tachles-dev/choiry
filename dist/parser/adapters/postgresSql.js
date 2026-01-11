"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.postgresSqlAdapter = void 0;
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const expandPaths_1 = require("../../utils/expandPaths");
const KEYWORDS = new Set([
    "not",
    "null",
    "default",
    "primary",
    "key",
    "references",
    "unique",
    "constraint",
    "check",
    "collate",
]);
function stripSqlComments(sql) {
    // remove -- line comments
    const noLine = sql.replace(/--.*$/gm, "");
    // remove /* */ block comments
    return noLine.replace(/\/\*[\s\S]*?\*\//g, "");
}
function normalizeIdent(raw) {
    const t = raw.trim();
    if (!t)
        return t;
    if (t.startsWith('"') && t.endsWith('"'))
        return t.slice(1, -1).replace(/""/g, '"');
    return t;
}
function splitTopLevelCommaList(text) {
    const out = [];
    let depth = 0;
    let current = "";
    for (let i = 0; i < text.length; i++) {
        const ch = text[i] ?? "";
        if (ch === "(")
            depth++;
        if (ch === ")")
            depth = Math.max(0, depth - 1);
        if (ch === "," && depth === 0) {
            const trimmed = current.trim();
            if (trimmed)
                out.push(trimmed);
            current = "";
            continue;
        }
        current += ch;
    }
    const last = current.trim();
    if (last)
        out.push(last);
    return out;
}
function extractCreateTableBlocks(sql) {
    const blocks = [];
    const lower = sql.toLowerCase();
    let i = 0;
    while (i < lower.length) {
        const idx = lower.indexOf("create table", i);
        if (idx === -1)
            break;
        // Find table name (token after CREATE TABLE)
        const after = sql.slice(idx + "create table".length);
        const nameMatch = /^\s+([^\s(]+)\s*\(/i.exec(after);
        if (!nameMatch) {
            i = idx + 10;
            continue;
        }
        const name = normalizeIdent(nameMatch[1] ?? "");
        // Find body by scanning parentheses from the first '(' after name
        const startParenGlobal = idx + "create table".length + (nameMatch[0]?.length ?? 0) - 1;
        let depth = 0;
        let j = startParenGlobal;
        let bodyStart = -1;
        let bodyEnd = -1;
        for (; j < sql.length; j++) {
            const ch = sql[j] ?? "";
            if (ch === "(") {
                depth++;
                if (depth === 1)
                    bodyStart = j + 1;
            }
            else if (ch === ")") {
                depth--;
                if (depth === 0) {
                    bodyEnd = j;
                    break;
                }
            }
        }
        if (bodyStart === -1 || bodyEnd === -1) {
            i = idx + 10;
            continue;
        }
        const body = sql.slice(bodyStart, bodyEnd);
        blocks.push({ name, body });
        i = bodyEnd + 1;
    }
    return blocks;
}
function parseColumnsAndConstraints(tableName, body) {
    const attributes = [];
    const primaryKey = [];
    const unique = [];
    const relationships = [];
    const items = splitTopLevelCommaList(body);
    for (const item of items) {
        const trimmed = item.trim();
        if (!trimmed)
            continue;
        const lower = trimmed.toLowerCase();
        // Table-level constraints
        if (lower.startsWith("primary key")) {
            const m = /primary\s+key\s*\(([^)]+)\)/i.exec(trimmed);
            const cols = m?.[1]
                ? m[1]
                    .split(",")
                    .map((s) => normalizeIdent(s))
                    .map((s) => s.trim())
                    .filter(Boolean)
                : [];
            primaryKey.push(...cols);
            continue;
        }
        if (lower.startsWith("unique")) {
            const m = /unique\s*\(([^)]+)\)/i.exec(trimmed);
            const cols = m?.[1]
                ? m[1]
                    .split(",")
                    .map((s) => normalizeIdent(s))
                    .map((s) => s.trim())
                    .filter(Boolean)
                : [];
            if (cols.length > 0)
                unique.push({ columns: cols });
            continue;
        }
        if (lower.startsWith("constraint")) {
            // Handle "CONSTRAINT name PRIMARY KEY (...)" or UNIQUE
            const pk = /primary\s+key\s*\(([^)]+)\)/i.exec(trimmed);
            if (pk?.[1]) {
                const cols = pk[1]
                    .split(",")
                    .map((s) => normalizeIdent(s))
                    .map((s) => s.trim())
                    .filter(Boolean);
                primaryKey.push(...cols);
                continue;
            }
            const uq = /unique\s*\(([^)]+)\)/i.exec(trimmed);
            if (uq?.[1]) {
                const cols = uq[1]
                    .split(",")
                    .map((s) => normalizeIdent(s))
                    .map((s) => s.trim())
                    .filter(Boolean);
                if (cols.length > 0)
                    unique.push({ columns: cols });
                continue;
            }
            // Ignore other constraints for MVP
            continue;
        }
        // Column definition
        // Syntax: name type [constraints...]
        const tokens = trimmed.split(/\s+/);
        if (tokens.length < 2)
            continue;
        const colName = normalizeIdent(tokens[0] ?? "");
        // Gather type tokens until we hit a keyword
        let typeTokens = [];
        let k = 1;
        for (; k < tokens.length; k++) {
            const t = tokens[k] ?? "";
            const tl = t.toLowerCase();
            if (KEYWORDS.has(tl))
                break;
            typeTokens.push(t);
        }
        const type = typeTokens.join(" ").trim() || (tokens[1] ?? "");
        const rest = tokens.slice(k).join(" ");
        const restLower = rest.toLowerCase();
        const notNull = /\bnot\s+null\b/i.test(rest);
        const inlinePk = /\bprimary\s+key\b/i.test(rest);
        const isUnique = /\bunique\b/i.test(rest);
        const defaultMatch = /\bdefault\b\s+([^\s,]+(?:\([^)]*\))?)/i.exec(rest);
        const defaultValue = defaultMatch?.[1]?.trim();
        const nullable = !(notNull || inlinePk);
        attributes.push({
            name: colName,
            type,
            nullable,
            ...(defaultValue !== undefined ? { defaultValue } : {}),
        });
        if (inlinePk)
            primaryKey.push(colName);
        if (isUnique)
            unique.push({ columns: [colName] });
        // Inline references: REFERENCES users(id) ON DELETE CASCADE
        const refMatch = /\breferences\s+([^\s(]+)\s*\(([^)]+)\)/i.exec(rest);
        if (refMatch) {
            const refTable = normalizeIdent(refMatch[1] ?? "");
            const refCol = normalizeIdent(refMatch[2] ?? "").trim();
            const odMatch = /\bon\s+delete\s+(cascade|set\s+null|restrict|no\s+action)/i.exec(restLower);
            const odRaw = odMatch?.[1];
            const onDelete = odRaw === "cascade"
                ? "CASCADE"
                : odRaw === "set null"
                    ? "SET_NULL"
                    : odRaw === "restrict"
                        ? "RESTRICT"
                        : odRaw === "no action"
                            ? "NO_ACTION"
                            : undefined;
            relationships.push({
                from: { entity: tableName, attribute: colName },
                to: { entity: refTable, attribute: refCol },
                ...(onDelete ? { onDelete } : {}),
            });
        }
    }
    return {
        attributes,
        primaryKey: Array.from(new Set(primaryKey)),
        unique,
        relationships,
    };
}
exports.postgresSqlAdapter = {
    name: "postgres",
    filePatterns: ["**/*.sql"],
    async parse(paths) {
        const expanded = await (0, expandPaths_1.expandPaths)(paths);
        if (expanded.length === 0) {
            throw new Error(`Postgres SQL adapter parse() found no matching files for: ${paths.join(", ")}`);
        }
        const texts = await Promise.all(expanded.map(async (p) => {
            const abs = node_path_1.default.resolve(process.cwd(), p);
            return (0, promises_1.readFile)(abs, "utf8");
        }));
        const sql = stripSqlComments(texts.join("\n\n"));
        const blocks = extractCreateTableBlocks(sql);
        const entities = [];
        const relationships = [];
        for (const b of blocks) {
            const { attributes, primaryKey, unique, relationships: rels } = parseColumnsAndConstraints(b.name, b.body);
            entities.push({
                name: b.name.includes(".") ? b.name.split(".").slice(-1)[0] : b.name,
                ...(b.name.includes(".") ? { schema: b.name.split(".")[0] } : {}),
                attributes,
                primaryKey,
                ...(unique.length > 0 ? { unique } : {}),
            });
            relationships.push(...rels);
        }
        // Deterministic ordering
        entities.sort((a, b) => `${a.schema ?? ""}.${a.name}`.localeCompare(`${b.schema ?? ""}.${b.name}`));
        relationships.sort((a, b) => {
            const ak = `${a.from.entity}.${a.from.attribute}->${a.to.entity}.${a.to.attribute}`;
            const bk = `${b.from.entity}.${b.from.attribute}->${b.to.entity}.${b.to.attribute}`;
            return ak.localeCompare(bk);
        });
        return { entities, relationships };
    },
};
//# sourceMappingURL=postgresSql.js.map