import type { PrismaClient } from "../../generated/prisma/client";

export type SeedOptions = {
  userCount: number;
  postCount: number;
  // Average views per user; actual per-user counts will vary.
  avgViewsPerUser: number;
  // Probability a view becomes a read (varies per user).
  baseReadRate: number;
  daysBack: number;
  randomSeed: number;
  resetFirst: boolean;
};

export type SeedSummary = {
  usersCreated: number;
  postsCreated: number;
  postViewsCreated: number;
  postReadsCreated: number;
  dbFile?: string;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function randInt(rng: () => number, minInclusive: number, maxInclusive: number): number {
  return Math.floor(rng() * (maxInclusive - minInclusive + 1)) + minInclusive;
}

function randNormal(rng: () => number, mean: number, stdDev: number): number {
  // Box-Muller
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return mean + z * stdDev;
}

function randLogNormal(rng: () => number, mu: number, sigma: number): number {
  return Math.exp(randNormal(rng, mu, sigma));
}

function chunk<T>(items: readonly T[], chunkSize: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    out.push(items.slice(i, i + chunkSize));
  }
  return out;
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]!;
}

function makeEmail(name: string, i: number): string {
  const safe = name.toLowerCase().replace(/[^a-z]/g, "");
  return `${safe || "user"}${i}@example.com`;
}

function makeTitle(rng: () => number, i: number): string {
  const adjectives = ["Tiny", "Practical", "Hidden", "Odd", "Fast", "Slow", "Jaggy", "Smooth", "Quiet", "Loud"];
  const nouns = ["Guide", "Story", "Experiment", "Note", "Memo", "Post", "Idea", "Deep Dive", "Snippet", "Walkthrough"];
  return `${pick(rng, adjectives)} ${pick(rng, nouns)} #${i}`;
}

function makeContent(rng: () => number): { content: string; approxWords: number } {
  // Keep it simple and deterministic-ish: vary paragraph count & sentence count.
  const sentences = [
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit.",
    "Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.",
    "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.",
    "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.",
    "Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.",
    "Integer nec odio. Praesent libero. Sed cursus ante dapibus diam.",
    "Suspendisse potenti. Nullam ac tortor vitae purus faucibus ornare.",
    "Vestibulum lacinia arcu eget nulla.",
  ];

  const paragraphCount = randInt(rng, 1, 8);
  const paragraphs: string[] = [];
  let words = 0;

  for (let p = 0; p < paragraphCount; p++) {
    const sentenceCount = randInt(rng, 2, 6);
    const parts: string[] = [];
    for (let s = 0; s < sentenceCount; s++) {
      const sentence = pick(rng, sentences);
      parts.push(sentence);
      words += sentence.split(/\s+/).filter(Boolean).length;
    }
    paragraphs.push(parts.join(" "));
  }

  return { content: paragraphs.join("\n\n"), approxWords: words };
}

export async function seedDatabase(prisma: PrismaClient, opts?: Partial<SeedOptions>): Promise<SeedSummary> {
  const options: SeedOptions = {
    userCount: 100,
    postCount: 1000,
    avgViewsPerUser: 70,
    baseReadRate: 0.55,
    daysBack: 30,
    randomSeed: 1337,
    resetFirst: true,
    ...opts,
  };

  const rng = mulberry32(options.randomSeed);

  if (options.resetFirst) {
    // Delete children first for SQLite FK sanity.
    await prisma.postRead.deleteMany();
    await prisma.postView.deleteMany();
    await prisma.post.deleteMany();
    await prisma.user.deleteMany();
  }

  const namesFirst = ["Alex", "Sam", "Taylor", "Jordan", "Morgan", "Casey", "Riley", "Avery", "Jamie", "Cameron"];
  const namesLast = ["Lee", "Patel", "Kim", "Garcia", "Brown", "Nguyen", "Smith", "Johnson", "Chen", "Lopez"];

  const usersData = Array.from({ length: options.userCount }, (_v, i) => {
    const name = `${pick(rng, namesFirst)} ${pick(rng, namesLast)}`;
    return {
      name,
      email: makeEmail(name, i + 1),
    };
  });

  await prisma.user.createMany({ data: usersData });
  const users = await prisma.user.findMany({ select: { id: true } });

  // Create posts with varied length.
  const postsData = Array.from({ length: options.postCount }, (_v, i) => {
    const authorId = pick(rng, users).id;
    const { content, approxWords } = makeContent(rng);

    const published = rng() < 0.92;
    const title = makeTitle(rng, i + 1);

    // Slightly bias longer content to be less often published.
    const publishedFinal = published && (approxWords < 250 || rng() < 0.85);

    return {
      authorId,
      title,
      content,
      published: publishedFinal,
      // Store length proxies in content; used below to compute read duration.
      __approxWords: approxWords,
    };
  });

  // Prisma doesn't allow extra fields, so create posts in two phases.
  const postsCreateData = postsData.map((p) => ({
    authorId: p.authorId,
    title: p.title,
    content: p.content,
    published: p.published,
  }));

  // Batch inserts to avoid SQLite variable limits.
  for (const batch of chunk(postsCreateData, 200)) {
    await prisma.post.createMany({ data: batch });
  }

  const posts = await prisma.post.findMany({ select: { id: true } });

  // Build quick lookup for approxWords by postId using insertion order.
  // This is deterministic because we inserted in original order and then fetch all; in SQLite autoincrement keeps order.
  const postIdToApproxWords = new Map<number, number>();
  const postsSortedById = [...posts].sort((a, b) => a.id - b.id);
  for (let i = 0; i < postsSortedById.length; i++) {
    postIdToApproxWords.set(postsSortedById[i]!.id, postsData[i]!.__approxWords);
  }

  const now = Date.now();
  const startWindow = now - options.daysBack * 24 * 60 * 60 * 1000;

  // User profiles for read behavior.
  const userProfiles = users.map((u, idx) => {
    // Speed in px/s: lognormal-ish; clamp to keep sane.
    const speedMean = clamp(randLogNormal(rng, Math.log(550), 0.45), 180, 1400);
    const jaggyTendency = clamp(randNormal(rng, 0.22, 0.12), 0.03, 0.65); // higher = more jaggy

    // Activity multiplier: some users very active.
    const activityMult = clamp(randLogNormal(rng, Math.log(1.0), 0.7), 0.2, 4.5);
    const readRate = clamp(options.baseReadRate + randNormal(rng, 0, 0.12), 0.15, 0.9);

    return {
      userId: u.id,
      speedMean,
      jaggyTendency,
      activityMult,
      readRate,
      // keep deterministic variety even if ids are sequential
      salt: idx + 1,
    };
  });

  const views: { userId: number; postId: number; viewedAt: Date }[] = [];
  const reads: {
    userId: number;
    postId: number;
    startedAt: Date;
    finishedAt: Date;
    readMs: number;
    percentRead: number;
    scrollSpeedPxPerSecAvg: number;
    scrollSpeedPxPerSecStd: number;
    jagginessScore: number;
  }[] = [];

  // Generate views + reads.
  for (const profile of userProfiles) {
    const viewCount = clamp(Math.round(options.avgViewsPerUser * profile.activityMult), 8, 260);

    for (let i = 0; i < viewCount; i++) {
      const postId = pick(rng, posts).id;
      const viewedAtMs = randInt(rng, startWindow, now);
      const viewedAt = new Date(viewedAtMs);

      views.push({ userId: profile.userId, postId, viewedAt });

      if (rng() > profile.readRate) continue;

      const approxWords = postIdToApproxWords.get(postId) ?? 180;
      // Approx reading time model: base words/min derived from scroll speed.
      // Faster scroll => higher WPM.
      const wpm = clamp(180 + (profile.speedMean - 400) * 0.25, 120, 480);
      const expectedMs = (approxWords / wpm) * 60_000;

      const noise = clamp(randNormal(rng, 1.0, 0.28), 0.35, 2.3);
      const readMs = Math.round(clamp(expectedMs * noise, 3_000, 6 * 60_000));

      const startedAtMs = viewedAtMs + randInt(rng, 0, 90_000);
      const finishedAtMs = startedAtMs + readMs;

      // Completion correlates with reading time relative to expected.
      const completion = clamp((readMs / expectedMs) * clamp(randNormal(rng, 0.98, 0.12), 0.6, 1.25), 0.08, 1.0);

      const jagginess = clamp(profile.jaggyTendency + randNormal(rng, 0, 0.08), 0.02, 0.9);
      const speedAvg = clamp(profile.speedMean * clamp(randNormal(rng, 1.0, 0.12), 0.6, 1.6), 120, 1800);
      const speedStd = clamp(speedAvg * jagginess, 10, 1200);

      reads.push({
        userId: profile.userId,
        postId,
        startedAt: new Date(startedAtMs),
        finishedAt: new Date(finishedAtMs),
        readMs,
        percentRead: Number(completion.toFixed(3)),
        scrollSpeedPxPerSecAvg: Number(speedAvg.toFixed(2)),
        scrollSpeedPxPerSecStd: Number(speedStd.toFixed(2)),
        jagginessScore: Number(jagginess.toFixed(3)),
      });
    }
  }

  for (const batch of chunk(views, 500)) {
    await prisma.postView.createMany({ data: batch });
  }

  for (const batch of chunk(reads, 500)) {
    await prisma.postRead.createMany({ data: batch });
  }

  return {
    usersCreated: options.userCount,
    postsCreated: options.postCount,
    postViewsCreated: views.length,
    postReadsCreated: reads.length,
    dbFile: process.env.DATABASE_URL,
  };
}
