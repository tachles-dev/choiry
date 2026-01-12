import "dotenv/config";
import express from "express";
import path from "node:path";
import fs from "node:fs";

import { prisma } from "./lib/prisma";
import { prismaSqlExecutor } from "./lib/sqlExecutor";
import { seedDatabase } from "./lib/seed";
import { queries } from "./choiry";

const app = express();
app.use(express.json());

app.use(express.static(path.join(process.cwd(), "public")));

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/seed", async (_req, res) => {
  const summary = await seedDatabase(prisma, {
    userCount: 100,
    postCount: 1000,
    avgViewsPerUser: 70,
    baseReadRate: 0.55,
    daysBack: 30,
    randomSeed: 1337,
    resetFirst: true,
  });

  res.json({ ok: true, summary });
});

app.get("/users", async (_req, res) => {
  // Back-compat route.
  const users = await queries.user.findUserMany(prismaSqlExecutor, { limit: 20 });
  res.json({ ok: true, users });
});

app.get("/api/generated/users", async (req, res) => {
  const limit = Number(req.query.limit ?? 10);
  const users = await queries.user.findUserMany(prismaSqlExecutor, { limit: Math.max(1, Math.min(200, limit)) });
  res.json({ ok: true, users });
});

app.get("/api/generated/posts", async (req, res) => {
  const limit = Number(req.query.limit ?? 10);
  const posts = await queries.post.findPostMany(prismaSqlExecutor, { limit: Math.max(1, Math.min(200, limit)) });
  res.json({ ok: true, posts });
});

app.get("/api/analytics/overview", async (_req, res) => {
  const [users, posts, views, reads, readAgg] = await Promise.all([
    prisma.user.count(),
    prisma.post.count(),
    prisma.postView.count(),
    prisma.postRead.count(),
    prisma.postRead.aggregate({
      _avg: { readMs: true, scrollSpeedPxPerSecAvg: true },
    }),
  ]);

  const jaggyCount = reads
    ? await prisma.postRead.count({ where: { jagginessScore: { gt: 0.35 } } })
    : 0;

  res.json({
    users,
    posts,
    views,
    reads,
    avgReadSeconds: readAgg._avg.readMs == null ? null : Number(readAgg._avg.readMs) / 1000,
    avgScrollSpeedPxPerSec: readAgg._avg.scrollSpeedPxPerSecAvg == null ? null : Number(readAgg._avg.scrollSpeedPxPerSecAvg),
    jaggyRate: reads ? jaggyCount / reads : 0,
    db: process.env.DATABASE_URL ?? null,
  });
});

app.get("/api/analytics/top-posts", async (req, res) => {
  const limit = Math.max(1, Math.min(50, Number(req.query.limit ?? 10)));

  const topViews = await prisma.postView.groupBy({
    by: ["postId"],
    _count: { id: true },
    // Prisma's SQLite groupBy ordering uses per-field count keys.
    // Count any non-nullable column to approximate total rows.
    orderBy: { _count: { id: "desc" } },
    take: limit,
  });

  const postIds = topViews.map((x) => x.postId);
  const [posts, readsAgg, jaggyAgg] = await Promise.all([
    prisma.post.findMany({ where: { id: { in: postIds } }, select: { id: true, title: true } }),
    prisma.postRead.groupBy({
      by: ["postId"],
      where: { postId: { in: postIds } },
      _count: { _all: true },
      _avg: { readMs: true },
    }),
    prisma.postRead.groupBy({
      by: ["postId"],
      where: { postId: { in: postIds }, jagginessScore: { gt: 0.35 } },
      _count: { _all: true },
    }),
  ]);

  const postById = new Map(posts.map((p) => [p.id, p]));
  const readsByPost = new Map(readsAgg.map((r) => [r.postId, r]));
  const jaggyByPost = new Map(jaggyAgg.map((r) => [r.postId, r._count._all]));

  const items = topViews.map((v) => {
    const read = readsByPost.get(v.postId);
    const reads = read?._count._all ?? 0;
    const jaggy = jaggyByPost.get(v.postId) ?? 0;

    return {
      postId: v.postId,
      title: postById.get(v.postId)?.title ?? null,
      views: v._count.id,
      reads,
      avgReadSeconds: read?._avg.readMs == null ? null : Number(read._avg.readMs) / 1000,
      jaggyRate: reads ? jaggy / reads : 0,
    };
  });

  res.json({ items });
});

app.get("/api/analytics/top-users", async (req, res) => {
  const limit = Math.max(1, Math.min(50, Number(req.query.limit ?? 10)));

  const topViews = await prisma.postView.groupBy({
    by: ["userId"],
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: limit,
  });

  const userIds = topViews.map((x) => x.userId);
  const [users, readsAgg, completedAgg, speedAgg] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } }),
    prisma.postRead.groupBy({
      by: ["userId"],
      where: { userId: { in: userIds } },
      _count: { _all: true },
    }),
    prisma.postRead.groupBy({
      by: ["userId"],
      where: { userId: { in: userIds }, percentRead: { gte: 0.9 } },
      _count: { _all: true },
    }),
    prisma.postRead.groupBy({
      by: ["userId"],
      where: { userId: { in: userIds } },
      _avg: { scrollSpeedPxPerSecAvg: true },
    }),
  ]);

  const userById = new Map(users.map((u) => [u.id, u]));
  const readsByUser = new Map(readsAgg.map((r) => [r.userId, r._count._all]));
  const completedByUser = new Map(completedAgg.map((r) => [r.userId, r._count._all]));
  const speedByUser = new Map(speedAgg.map((r) => [r.userId, r._avg.scrollSpeedPxPerSecAvg]));

  const items = topViews.map((v) => {
    const reads = readsByUser.get(v.userId) ?? 0;
    const completed = completedByUser.get(v.userId) ?? 0;

    return {
      userId: v.userId,
      name: userById.get(v.userId)?.name ?? null,
      views: v._count.id,
      reads,
      completionRate: reads ? completed / reads : 0,
      avgScrollSpeedPxPerSec:
        speedByUser.get(v.userId) == null ? null : Number(speedByUser.get(v.userId)),
    };
  });

  res.json({ items });
});

function parseChoiryTypes(source: string): Record<string, Array<{ name: string; type: string }>> {
  const out: Record<string, Array<{ name: string; type: string }>> = {};

  const interfaceRe = /export\s+interface\s+(\w+)\s*\{([\s\S]*?)\n\}/g;
  let m: RegExpExecArray | null;
  while ((m = interfaceRe.exec(source))) {
    const iface = m[1]!;
    const body = m[2] ?? "";
    const fields: Array<{ name: string; type: string }> = [];

    for (const rawLine of body.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      // e.g. `id: number;`
      const fm = /^([a-zA-Z_][\w]*)\s*:\s*([^;]+);?$/.exec(line);
      if (!fm) continue;
      fields.push({ name: fm[1]!, type: fm[2]!.trim() });
    }

    out[iface] = fields;
  }

  return out;
}

app.get("/api/explorer/meta", async (_req, res) => {
  const choiryDir = path.join(process.cwd(), "src", "choiry");
  const diagnosticsPath = path.join(choiryDir, "diagnostics.json");
  const typesPath = path.join(choiryDir, "types.ts");

  const diagnostics = JSON.parse(fs.readFileSync(diagnosticsPath, "utf8")) as {
    tables: string[];
    relations: unknown[];
  };

  const typesSource = fs.readFileSync(typesPath, "utf8");
  const entities = parseChoiryTypes(typesSource);

  const queryNamespaces = Object.keys(queries).sort();
  const queryIndex: Record<string, Array<{ name: string; kind: string }>> = {};

  for (const ns of queryNamespaces) {
    const mod = (queries as Record<string, Record<string, unknown>>)[ns];
    const fns = Object.keys(mod)
      .filter((k) => typeof mod[k] === "function")
      .sort();

    queryIndex[ns] = fns.map((name) => {
      const kind = name.endsWith("Prompts")
        ? "prompt-multi"
        : name.endsWith("Prompt")
          ? "prompt"
          : "execute";
      return { name, kind };
    });
  }

  res.json({
    tables: diagnostics.tables,
    relations: diagnostics.relations,
    entities,
    queryNamespaces,
    queries: queryIndex,
  });
});

app.post("/api/explorer/run", async (req, res) => {
  const started = Date.now();
  const body = (req.body ?? {}) as {
    namespace?: string;
    name?: string;
    params?: unknown;
    mode?: "prompt" | "execute";
  };

  const namespace = body.namespace;
  const name = body.name;
  const mode = body.mode ?? "prompt";

  const isPromptFn = name?.endsWith("Prompt") || name?.endsWith("Prompts");

  if (!namespace || !name) {
    res.status(400).json({ ok: false, error: "Missing namespace or name" });
    return;
  }

  const mod = (queries as Record<string, Record<string, unknown>>)[namespace];
  const fn = mod?.[name];
  if (typeof fn !== "function") {
    res.status(404).json({ ok: false, error: "Unknown generated function" });
    return;
  }

  try {
    let result: unknown;
    if (mode === "execute") {
      if (isPromptFn) {
        res.status(400).json({ ok: false, error: "Cannot execute a *Prompt function; pick the non-Prompt variant" });
        return;
      }

      // Most generated executors take (db, params?)
      result = await (fn as (db: unknown, params?: unknown) => Promise<unknown>)(
        prismaSqlExecutor,
        body.params,
      );
    } else {
      if (!isPromptFn) {
        res.status(400).json({ ok: false, error: "Prompt mode expects a *Prompt/*Prompts function. Switch Mode to Execute or select a Prompt function." });
        return;
      }
      // Prompt builders take (params?)
      result = (fn as (params?: unknown) => unknown)(body.params);
    }

    res.json({ ok: true, mode, namespace, name, result, durationMs: Date.now() - started });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err) });
  }
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`Listening on http://localhost:${port}`);
});
