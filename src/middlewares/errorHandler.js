const AppError = require("../utils/AppError");

function notFound(req, res, next) {
  next(new AppError(404, "NOT_FOUND", "Route not found"));
}

// Maps known Prisma error codes to clean HTTP errors.
function fromPrismaError(err) {
  switch (err.code) {
    case "P2002":
      return new AppError(
        409,
        "CONFLICT",
        "A record with the same unique value already exists",
      );
    case "P2003":
      return new AppError(
        409,
        "CONFLICT",
        "Operation violates a relation with other records",
      );
    case "P2025":
      return new AppError(404, "NOT_FOUND", "Record not found");
    default:
      return null;
  }
}

// Single error format: { error: { code, message, details } }
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const known = err instanceof AppError ? err : fromPrismaError(err);
  if (known) {
    return res.status(known.status).json({
      error: {
        code: known.code,
        message: known.message,
        details: known.details,
      },
    });
  }

  if (err.type === "entity.parse.failed") {
    return res
      .status(400)
      .json({
        error: { code: "INVALID_JSON", message: "Malformed JSON body" },
      });
  }
  if (err.type === "entity.too.large") {
    return res
      .status(413)
      .json({
        error: { code: "PAYLOAD_TOO_LARGE", message: "Body too large" },
      });
  }

  console.error(err); // never leak internals to the client
  res
    .status(500)
    .json({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
    });
}

module.exports = { notFound, errorHandler };
