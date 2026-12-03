require("dotenv").config();

const { JWT_SECRET, PORT, TOKEN_TTL_SECONDS } = process.env;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET is required and must be at least 32 characters");
}

module.exports = {
  port: Number(PORT) || 3000,
  jwtSecret: JWT_SECRET,
  tokenTtlSeconds: Number(TOKEN_TTL_SECONDS) || 3600,
};
