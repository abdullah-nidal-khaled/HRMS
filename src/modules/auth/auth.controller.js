const asyncHandler = require("../../utils/asyncHandler");
const authService = require("./auth.service");

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  res.json(await authService.login(email, password));
});

const me = (req, res) => res.json({ user: req.user });

module.exports = { login, me };
