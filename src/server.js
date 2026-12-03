const { port } = require("./config/env");
const app = require("./app");

const server = app.listen(port, () =>
  console.log(`Server running on port ${port}`),
);
server.headersTimeout = 20_000;
server.requestTimeout = 30_000;
