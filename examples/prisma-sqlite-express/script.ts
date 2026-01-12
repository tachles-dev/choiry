import { prisma } from "./src/lib/prisma";

async function main() {
  const user = await prisma.user.create({
    data: {
      name: "Alice",
      email: `alice+${Date.now()}@example.com`,
      posts: {
        create: {
          title: "Hello World",
          content: "This is my first post!",
          published: true,
        },
      },
    },
    include: { posts: true },
  });

  // eslint-disable-next-line no-console
  console.log("Created user:", user);

  const allUsers = await prisma.user.findMany({ include: { posts: true } });
  // eslint-disable-next-line no-console
  console.log("All users:", JSON.stringify(allUsers, null, 2));
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
