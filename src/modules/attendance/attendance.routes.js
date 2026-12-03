const router = require("express").Router();
const authenticate = require("../../middlewares/authenticate");
const authorize = require("../../middlewares/authorize");
const validate = require("../../middlewares/validate");
const controller = require("./attendance.controller");
const { listAttendanceQuerySchema } = require("./attendance.schemas");

router.use(authenticate);

router.post("/check-in", controller.checkIn);
router.post("/check-out", controller.checkOut);
router.get(
  "/me",
  validate(listAttendanceQuerySchema, "query"),
  controller.listMine,
);
router.get(
  "/",
  authorize("ADMIN", "MANAGER"),
  validate(listAttendanceQuerySchema, "query"),
  controller.listTeam,
);

module.exports = router;
