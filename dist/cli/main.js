#!/usr/bin/env node
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const commander_1 = require("commander");
const node_fs_1 = require("node:fs");
const node_path_1 = __importDefault(require("node:path"));
const chokidar_1 = __importDefault(require("chokidar"));
const loader_1 = require("../config/loader");
const analyzer_1 = require("../analyzer");
const composer_1 = require("../composer");
const dialects_1 = require("../core/dialects");
const diagnostics_1 = require("../core/diagnostics");
const generator_1 = require("../generator");
const resolveAdapter_1 = require("../parser/resolveAdapter");
const toIr_1 = require("../parser/toIr");
const exitCodes_1 = require("../utils/exitCodes");
const validate_1 = require("../validate");
async function runPipelineOnce(config, options) {
    const adapter = (0, resolveAdapter_1.resolveAdapterFromPaths)(config.schema.paths);
    if (!adapter) {
        throw new Error(`No adapter found for schema paths. (Only Prisma is implemented right now). Paths: ${config.schema.paths.join(", ")}`);
    }
    const dialect = config.schema.dialect === "auto" ? (0, dialects_1.getDialectMapper)(adapter.name) : (0, dialects_1.getDialectMapper)(config.schema.dialect);
    if (!dialect) {
        throw new Error(`No dialect mapper found for '${config.schema.dialect}'.`);
    }
    const diagnostics = new diagnostics_1.DiagnosticsCollector();
    const raw = await adapter.parse(config.schema.paths);
    const ir = (0, analyzer_1.analyzeSchema)((0, toIr_1.toIR)(raw, { dialect, diagnostics }));
    const composed = (0, composer_1.composeQuestions)(ir, {
        maxLevel: config.questions.maxLevel,
        readOnly: config.questions.readOnly,
    });
    const generated = (0, generator_1.generateOutputFiles)(ir, composed.plans, { queryFormat: config.output.queryFormat });
    const base = {
        adapterName: adapter.name,
        dialectName: ir.dialect,
        tables: [...ir.tables.keys()],
        relations: ir.relations,
        plans: composed.plans.map((p) => ({ kind: p.kind, name: p.name, table: p.table })),
        diagnostics: diagnostics.entries,
        ir,
        composedPlans: composed.plans,
        generated,
        generatedFiles: generated.files.map((f) => f.relativePath),
    };
    if (!options.write)
        return base;
    const write = (0, generator_1.writeGeneratedOutput)(config.output.dir, generated.files);
    return { ...base, write };
}
function nowStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
function configTemplate() {
    return `import { defineConfig } from "@tachles/choiry";

export default defineConfig({
  schema: {
    source: "file",
    paths: ["./prisma/schema.prisma", "./migrations/**/*.sql"],
    dialect: "auto",
  },

  watch: {
    enabled: true,
    debounceMs: 400,
  },

  output: {
    dir: "./src/choiry",
    queryFormat: "kysely",
    exportStyle: "barrel",
  },

  questions: {
    // Levels: 0=point lookups, 1=lists/counts, 2=joins+aggregations
    maxLevel: 2,
    readOnly: true,
    multiHopJoins: false,
  },

  naming: {
    tableToType: "pascal",
    columnToProperty: "camel",
    functions: "camel",
  },

  validation: {
    mode: "ir-only",
    connectionStringEnv: "DATABASE_URL",
  },

  intelligence: {
    enabled: false,
    provider: "openai",
    // LLM-proposed plans are also gated by levels: 0/1/2
    maxLevel: 2,
  },
});
`;
}
async function run() {
    const program = new commander_1.Command();
    // Expose version for debugging npx cache / install issues.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pkg = require("../../package.json");
    program.name("choiry").description("Choiry: generic-first, type-aware query SDK generator");
    if (pkg.version)
        program.version(pkg.version);
    program
        .command("init")
        .description("Create a choiry.config.ts in the current directory")
        .action(() => {
        const outPath = node_path_1.default.resolve(process.cwd(), "choiry.config.ts");
        if ((0, node_fs_1.existsSync)(outPath)) {
            console.error(`Config already exists at ${outPath}`);
            process.exitCode = exitCodes_1.ExitCode.Failure;
            return;
        }
        (0, node_fs_1.writeFileSync)(outPath, configTemplate(), { encoding: "utf8" });
        console.log(`Created ${outPath}`);
        process.exitCode = exitCodes_1.ExitCode.Success;
    });
    program
        .command("generate")
        .description("Generate outputs once")
        .option("--config <path>", "Path to choiry.config.ts")
        .option("--dry-run", "Compute outputs but do not write files")
        .action(async (opts) => {
        try {
            const { config, resolvedPath } = await (0, loader_1.loadConfig)(opts.config ? { configPath: opts.config } : {});
            if (opts.dryRun) {
                const result = await runPipelineOnce(config, { write: false });
                console.log(JSON.stringify({
                    resolvedPath,
                    adapter: result.adapterName,
                    dialect: result.dialectName,
                    outputDir: config.output.dir,
                    files: result.generatedFiles,
                    diagnostics: result.diagnostics,
                }, null, 2));
                process.exitCode = exitCodes_1.ExitCode.Success;
                return;
            }
            const result = await runPipelineOnce(config, { write: true });
            console.log(JSON.stringify({
                resolvedPath,
                adapter: result.adapterName,
                dialect: result.dialectName,
                outputDir: result.write.outputDir,
                changed: result.write.changed,
                fileCount: result.write.fileCount,
                hash: result.write.hash,
                tables: result.tables,
                relations: result.relations,
                plans: result.plans,
                diagnostics: result.diagnostics,
            }, null, 2));
            process.exitCode = exitCodes_1.ExitCode.Success;
        }
        catch (err) {
            console.error(err instanceof Error ? err.message : String(err));
            process.exitCode = exitCodes_1.ExitCode.Failure;
        }
    });
    program
        .command("watch")
        .description("Watch schema files and regenerate")
        .option("--config <path>", "Path to choiry.config.ts")
        .action(async (opts) => {
        try {
            const { config, resolvedPath } = await (0, loader_1.loadConfig)(opts.config ? { configPath: opts.config } : {});
            if (!config.watch.enabled) {
                console.warn(`[${nowStamp()}] watch.enabled=false in config; continuing anyway (CLI watch was requested).`);
            }
            const debounceMs = Math.max(0, config.watch.debounceMs ?? 0);
            console.log(`[${nowStamp()}] watching ${config.schema.paths.length} path(s) (debounce ${debounceMs}ms)`);
            let timer;
            let running = false;
            let pending = false;
            let lastTrigger = "startup";
            const run = async (trigger) => {
                lastTrigger = trigger;
                if (running) {
                    pending = true;
                    return;
                }
                running = true;
                try {
                    do {
                        pending = false;
                        const startedAt = Date.now();
                        try {
                            const result = await runPipelineOnce(config, { write: true });
                            const tookMs = Date.now() - startedAt;
                            const verb = result.write.changed ? "wrote" : "no-op";
                            console.log(`[${nowStamp()}] ${verb} ${result.write.fileCount} file(s) in ${tookMs}ms (${lastTrigger}) -> ${result.write.outputDir}`);
                        }
                        catch (err) {
                            console.error(`[${nowStamp()}] generation failed (${lastTrigger}):`, err instanceof Error ? err.message : String(err));
                        }
                    } while (pending);
                }
                finally {
                    running = false;
                }
            };
            const schedule = (trigger) => {
                if (timer)
                    clearTimeout(timer);
                timer = setTimeout(() => {
                    void run(trigger);
                }, debounceMs);
            };
            // Initial run
            await run("startup");
            const watcher = chokidar_1.default.watch(config.schema.paths, {
                ignoreInitial: true,
                awaitWriteFinish: {
                    stabilityThreshold: 200,
                    pollInterval: 100,
                },
            });
            watcher.on("all", (event, filePath) => {
                schedule(`${event}:${filePath}`);
            });
            const shutdown = async () => {
                console.log(`[${nowStamp()}] stopping watcher...`);
                await watcher.close();
                process.exitCode = exitCodes_1.ExitCode.Success;
                process.exit();
            };
            process.once("SIGINT", () => {
                void shutdown();
            });
            process.once("SIGTERM", () => {
                void shutdown();
            });
            console.log(`[${nowStamp()}] ready (config: ${resolvedPath})`);
        }
        catch (err) {
            console.error(err instanceof Error ? err.message : String(err));
            process.exitCode = exitCodes_1.ExitCode.Failure;
        }
    });
    program
        .command("inspect")
        .description("Print summarized parsed schema and detected relations")
        .option("--config <path>", "Path to choiry.config.ts")
        .action(async (opts) => {
        try {
            const { config } = await (0, loader_1.loadConfig)(opts.config ? { configPath: opts.config } : {});
            const result = await runPipelineOnce(config, { write: false });
            const ir = result.ir;
            const composed = { plans: result.composedPlans };
            const summary = {
                adapter: result.adapterName,
                dialect: result.dialectName,
                tableCount: ir.tables.size,
                tables: [...ir.tables.values()].map((t) => ({
                    name: t.schema ? `${t.schema}.${t.name}` : t.name,
                    columns: t.columns.length,
                    primaryKey: t.primaryKey,
                    unique: t.unique,
                    foreignKeys: t.columns
                        .filter((c) => c.references)
                        .map((c) => ({
                        column: c.name,
                        to: `${c.references.table}.${c.references.column}`,
                        onDelete: c.references.onDelete,
                    })),
                    semantics: t.columns.reduce((acc, c) => {
                        acc[c.name] = c.semantic;
                        return acc;
                    }, {}),
                })),
                relations: ir.relations,
                plans: {
                    count: composed.plans.length,
                    byKind: composed.plans.reduce((acc, p) => {
                        acc[p.kind] = (acc[p.kind] ?? 0) + 1;
                        return acc;
                    }, {}),
                },
                enums: [...ir.enums.entries()].map(([name, values]) => ({ name, values })),
                diagnosticsCount: result.diagnostics.length,
            };
            console.log(JSON.stringify(summary, null, 2));
            process.exitCode = exitCodes_1.ExitCode.Success;
        }
        catch (err) {
            console.error(err instanceof Error ? err.message : String(err));
            process.exitCode = exitCodes_1.ExitCode.Failure;
        }
    });
    program
        .command("validate")
        .description("Run validation only")
        .option("--config <path>", "Path to choiry.config.ts")
        .option("--json", "Print JSON output")
        .option("--strict", "Treat warnings as errors")
        .action(async (opts) => {
        try {
            const { config, resolvedPath } = await (0, loader_1.loadConfig)(opts.config ? { configPath: opts.config } : {});
            const pipeline = await runPipelineOnce(config, { write: false });
            const ir = pipeline.ir;
            const composed = { plans: pipeline.composedPlans };
            const diagnostics = pipeline.diagnostics;
            const mode = config.validation.mode;
            const result = mode === "db-explain"
                ? await (async () => {
                    const envName = config.validation.connectionStringEnv;
                    const conn = process.env[envName];
                    if (!conn) {
                        throw new Error(`Missing connection string env var '${envName}' for validation.mode=db-explain`);
                    }
                    return (0, validate_1.validateDbExplainPostgres)(ir, composed.plans, diagnostics, conn);
                })()
                : (0, validate_1.validateIrOnly)(ir, composed.plans, diagnostics);
            const strictOk = result.ok && (!opts.strict || result.warnings.length === 0);
            if (opts.json) {
                console.log(JSON.stringify({
                    resolvedPath,
                    ok: strictOk,
                    mode,
                    errorCount: result.errors.length,
                    warningCount: result.warnings.length,
                    ...(mode === "db-explain" && "explainedCount" in result
                        ? { explainedCount: result.explainedCount }
                        : {}),
                    errors: result.errors,
                    warnings: result.warnings,
                }, null, 2));
            }
            else {
                const status = strictOk ? "OK" : "FAILED";
                console.log(`${status}: ${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
                if (!result.ok) {
                    for (const e of result.errors) {
                        console.error(`- [${e.code}] ${e.message}`);
                    }
                }
            }
            process.exitCode = strictOk ? exitCodes_1.ExitCode.Success : exitCodes_1.ExitCode.Failure;
        }
        catch (err) {
            console.error(err instanceof Error ? err.message : String(err));
            process.exitCode = exitCodes_1.ExitCode.Failure;
        }
    });
    await program.parseAsync(process.argv);
}
run().catch((err) => {
    console.error(err instanceof Error ? err.stack ?? err.message : String(err));
    process.exitCode = exitCodes_1.ExitCode.Failure;
});
//# sourceMappingURL=main.js.map