const prisma = require("../config/db");
const AppError = require("../utils/AppError");
const asyncHandler = require("../utils/asyncHandler");
const { verifyToken } = require("../utils/token");

module.exports = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");

  const payload = scheme === "Bearer" ? verifyToken(token) : null;
  if (!payload)
    throw new AppError(401, "UNAUTHENTICATED", "Invalid or expired token");

  // Load the user on every request so role changes and deactivation apply immediately.
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, orgUnitId: true, isActive: true },
  });
  if (!user || !user.isActive) {
    throw new AppError(401, "UNAUTHENTICATED", "Invalid or expired token");
  }

  req.user = user;
  next();
});
