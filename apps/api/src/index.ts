import express, { Request, Response, NextFunction } from 'express';
import { createServer } from 'http';
import { setupSocketIO } from './socket';
import { startCronJobs } from './services/jobs';
import { refreshWordlists } from './services/moderation';
import { redisClient } from './redis';
import pino from 'pino';
import pinoHttp from 'pino-http';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/auth';
import onboardingRoutes from './routes/onboarding';
import adminRoutes from './routes/admin';
import chatRoutes from './routes/chat';
import helmet from 'helmet';
import cors from 'cors';
import { csrfProtection } from './middleware/csrf';
import * as Sentry from '@sentry/node';
import { PrismaClient } from '@prisma/client';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: [
    'req.headers.authorization',
    'req.headers.cookie',
    'req.headers["x-csrf-token"]',
    'req.body',
    'res.headers["set-cookie"]',
  ],
});
const app = express();
if (process.env.TRUSTED_PROXY)
  app.set('trust proxy', process.env.TRUSTED_PROXY === '1' ? 1 : process.env.TRUSTED_PROXY);
if (process.env.SENTRY_DSN)
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    beforeSend(event) {
      delete event.request;
      delete event.breadcrumbs;
      return event;
    },
  });
export const httpServer = createServer(app);
export const io = setupSocketIO(httpServer);

app.use(helmet());
app.use(
  cors({
    origin: process.env.ALLOWED_ORIGINS
      ? process.env.ALLOWED_ORIGINS.split(',')
      : 'http://localhost:3000',
    credentials: true,
  }),
);
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());
app.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(csrfProtection);
app.use(
  pinoHttp({
    logger,
    serializers: {
      req: (req) => ({ id: req.id, method: req.method }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  }),
);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

const db = new PrismaClient();
app.get('/ready', (_req, res) => {
  Promise.all([db.$queryRaw`SELECT 1`, redisClient.ping()])
    .then(() => res.json({ status: 'ready' }))
    .catch(() => res.status(503).json({ status: 'unavailable' }));
});

app.use('/auth', authRoutes);
app.use('/onboarding', onboardingRoutes);
app.use('/chat', chatRoutes);
app.use('/admin', adminRoutes);

// Central error handler
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return _next(err);
  logger.error('Request failed');
  res.status(500).json({ error: 'Internal Server Error' });
});

const PORT = process.env.PORT || 4000;

let server: ReturnType<typeof httpServer.listen>;

if (process.env.NODE_ENV !== 'test') {
  refreshWordlists(db)
    .then(() => {
      setInterval(
        () => refreshWordlists(db).catch(() => logger.error('Word list update failed')),
        60000,
      ).unref();
      if (process.env.RUN_RETENTION === 'true') startCronJobs();
      server = httpServer.listen(PORT, () => {
        logger.info(`Server running on port ${PORT}`);
      });
    })
    .catch(() => {
      logger.fatal('Database initialization failed');
      process.exit(1);
    });
  // Graceful shutdown
  const shutdown = () => {
    logger.info('Shutting down gracefully...');
    server.close(() => {
      logger.info('Closed out remaining connections.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

export { app };
