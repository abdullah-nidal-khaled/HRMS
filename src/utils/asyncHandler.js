// Forwards rejected promises to the error handler (Express 4 does not do it).
module.exports = (fn) => (req, res, next) => fn(req, res, next).catch(next);
