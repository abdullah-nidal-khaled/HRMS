const crypto = require("crypto");
const { jwtSecret, tokenTtlSeconds } = require("../config/env");

const b64url = (input) => Buffer.from(input).toString("base64url");
const sign = (data) =>
  crypto.createHmac("sha256", jwtSecret).update(data).digest("base64url");

const HEADER = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));

function createToken(userId) {
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(
    JSON.stringify({ sub: userId, iat: now, exp: now + tokenTtlSeconds }),
  );
  const data = `${HEADER}.${payload}`;
  return `${data}.${sign(data)}`;
}

// Returns the payload, or null when the token is invalid or expired.
function verifyToken(token) {
  const parts = typeof token === "string" ? token.split(".") : [];
  if (parts.length !== 3) return null;

  const [header, payload, signature] = parts;
  if (header !== HEADER) return null; // only our own HS256 header is accepted

  const expected = Buffer.from(sign(`${header}.${payload}`));
  const received = Buffer.from(signature);
  if (
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (
      typeof data.sub !== "string" ||
      data.exp <= Math.floor(Date.now() / 1000)
    )
      return null;
    return data;
  } catch {
    return null;
  }
}

module.exports = { createToken, verifyToken };
