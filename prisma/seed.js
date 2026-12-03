// Creates the first admin. Run once: node prisma/seed.js
require("dotenv").config();
const prisma = require("../src/config/db");
const { hashPassword } = require("../src/utils/password");

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password)
    throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env");

  await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      name: "Admin",
      email,
      passwordHash: await hashPassword(password),
      role: "ADMIN",
    },
  });
  console.log(`Admin ready: ${email}`);
}

main().finally(() => prisma.$disconnect());
