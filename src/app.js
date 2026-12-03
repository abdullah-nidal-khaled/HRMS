const express = require("express");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const cors = require("cors");
const { notFound, errorHandler } = require("./middlewares/errorHandler");

const app = express();

const allowed = (process.env.CORS_ORIGINS || "").split(",").filter(Boolean);

app.use(helmet());
app.use(cors({ origin: allowed.length ? allowed : false }));
app.use(express.json({ limit: "10kb" }));
app.use(
  rateLimit({
    windowMs: 60_000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);
app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/auth", require("./modules/auth/auth.routes"));
app.use("/api/users", require("./modules/users/users.routes"));
app.use("/api/org-units", require("./modules/org-units/org-units.routes"));
app.use("/api/attendance", require("./modules/attendance/attendance.routes"));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
