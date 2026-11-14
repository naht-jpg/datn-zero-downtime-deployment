import express from 'express';
import cors from 'cors';
import * as bodyParser from 'body-parser';
import routes from './app/routes/routes';
import HttpException from './app/models/http-exception.model';
import * as client from 'prom-client';

const app = express();

/**
 * App Configuration
 */

app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ---------- Prometheus metrics ----------
const register = new client.Registry();
register.setDefaultLabels({
  color: process.env.APP_COLOR || 'unknown',
  version: process.env.APP_VERSION || 'unknown',
});
client.collectDefaultMetrics({ register });

const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Tong so request HTTP',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});
const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Thoi gian xu ly request HTTP (giay)',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

app.get('/metrics', async (req: express.Request, res: express.Response) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    // Gom đường dẫn thành nhóm để tránh bùng nổ số nhãn do bot dò quét
    const route = req.route
      ? req.baseUrl + req.route.path
      : req.path === '/health' ? '/health'
      : req.path.startsWith('/api') ? '/api/*'
      : 'other';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequests.inc(labels);
    end(labels);
  });
  next();
});

// Request logging middleware
app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.info(
      `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`
    );
  });
  next();
});

// Fault injection (controlled, via environment variables)
app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  const mode = process.env.FAULT_MODE;
  if (!mode) return next();
  const scope = process.env.FAULT_PATH;
  if (scope && !req.path.startsWith(scope)) return next();
  if (mode === 'error') {
    return res.status(500).json({ status: 'error', message: 'Injected fault: simulated failure' });
  }
  if (mode === 'delay') {
    const delayMs = parseInt(process.env.FAULT_DELAY_MS || '3000', 10);
    return setTimeout(next, delayMs);
  }
  next();
});
app.use(routes);

// Serves images
app.use(express.static(__dirname + '/assets'));

app.get('/', (req: express.Request, res: express.Response) => {
  res.json({ status: 'API is running on /api' });
});

let shuttingDown = false;

app.get('/health', (req: express.Request, res: express.Response) => {
   if (shuttingDown) {
    return res.status(503).json({
      status: 'shutting_down',
      version: process.env.APP_VERSION || '1.0.0',
      color: process.env.APP_COLOR || 'blue',
    });
  }
  res.status(200).json({
    status: 'ok',
    version: process.env.APP_VERSION || '1.0.0',
    color: process.env.APP_COLOR || 'blue',
    timestamp: new Date().toISOString(),
    uptime: Math.round(process.uptime()),
  });
});

/* eslint-disable */
app.use(
  (
    err: Error | HttpException,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    // @ts-ignore
    if (err && err.name === 'UnauthorizedError') {
      return res.status(401).json({
        status: 'error',
        message: 'missing authorization credentials',
      });
      // @ts-ignore
    } else if (err && err.errorCode) {
      // @ts-ignore
      res.status(err.errorCode).json(err.message);
    } else if (err) {
      // @ts-ignore
      const status = err.status || err.statusCode || 500;
      res.status(status).json(err.message);
    }
  },
);

/**
 * Server activation
 */

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.info(`server up on port ${PORT}`);
});

// Nginx giữ kết nối keep-alive tới upstream; để Node giữ lâu hơn,
// tránh trường hợp Node đóng kết nối đúng lúc Nginx vừa gửi request vào
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`[${new Date().toISOString()}] nhận ${signal}: ngừng nhận kết nối mới`);
  server.close(() => {
    console.info(`[${new Date().toISOString()}] đã trả lời xong các request đang xử lý, thoát`);
    process.exit(0);
  });
  server.closeIdleConnections();   // đóng ngay các kết nối keep-alive đang rảnh
  setTimeout(() => {
    console.warn(`[${new Date().toISOString()}] quá 8 s, buộc đóng các kết nối còn lại`);
    server.closeAllConnections();
    process.exit(1);
  }, 8000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
