const prisma = require("../../config/db");
const AppError = require("../../utils/AppError");
const { verifyPassword } = require("../../utils/password");
const { createToken } = require("../../utils/token");

// Valid-format hash used when the email does not exist, so response time
// does not reveal which emails are registered.
const DUMMY_HASH = `${"00".repeat(16)}:${"00".repeat(64)}`;

async function login(email, password) {
  const user = await prisma.user.findUnique({ where: { email } });

  const passwordOk = await verifyPassword(
    password,
    user ? user.passwordHash : DUMMY_HASH,
  );
  if (!user || !passwordOk || !user.isActive) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }

  return {
    token: createToken(user.id),
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  };
}

module.exports = { login };
