import "dotenv/config";

import { PrismaClient } from "../generated/prisma/client";
import { seedDatabase } from "../src/lib/seed";

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const summary = await seedDatabase(prisma, {
    userCount: 100,
    postCount: 1000,
    avgViewsPerUser: 70,
    baseReadRate: 0.55,
    daysBack: 30,
    randomSeed: 1337,
    resetFirst: true,
  });

  // eslint-disable-next-line no-console
  console.log(JSON.stringify({ ok: true, summary }, null, 2));
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
