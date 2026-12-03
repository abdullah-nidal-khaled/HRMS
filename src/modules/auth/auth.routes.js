const router = require("express").Router();
const { z } = require("zod");
const rateLimit = require("express-rate-limit");
const validate = require("../../middlewares/validate");
const authenticate = require("../../middlewares/authenticate");
const controller = require("./auth.controller");

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
});

// Slows down password guessing: 10 attempts per 15 minutes per IP.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many attempts, try again later",
    },
  },
});

router.post("/login", loginLimiter, validate(loginSchema), controller.login);
router.get("/me", authenticate, controller.me);

module.exports = router;
