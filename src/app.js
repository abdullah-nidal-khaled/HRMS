const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { isProduction, publicHost, corsOrigins } = require('./config/env');
const { notFound, errorHandler } = require('./middlewares/errorHandler');

const app = express();

app.disable('x-powered-by');
if (isProduction) {
  // The app runs behind a TLS-terminating reverse proxy (Caddy, Nginx, load balancer).
  // Trusting it makes req.secure and req.ip reflect the real client connection.
  app.set('trust proxy', 1);

  // Second line of defense: refuse plain HTTP if the proxy was misconfigured.
  app.use((req, res, next) => {
    if (req.secure) return next();
    res.redirect(308, `https://${publicHost}${req.originalUrl}`);
  });
}

app.use(helmet());
app.use(cors({ origin: corsOrigins.length ? corsOrigins : false }));
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests, try again later' } },
  })
);
app.use(express.json({ limit: '10kb' }));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', require('./modules/auth/auth.routes'));
app.use('/api/users', require('./modules/users/users.routes'));
app.use('/api/org-units', require('./modules/org-units/org-units.routes'));
app.use('/api/attendance', require('./modules/attendance/attendance.routes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;