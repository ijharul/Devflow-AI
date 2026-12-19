const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const mongoose = require('mongoose');
const app = require('./src/app');
const connectDB = require('./src/config/db');

const PORT = process.env.PORT || 5000;
const SHUTDOWN_TIMEOUT_MS = 10000;

const warnMissingEnv = () => {
  const expectedVars = ['JWT_SECRET', 'MONGODB_URI', 'GROQ_API_KEY'];
  for (const key of expectedVars) {
    if (!process.env[key]) {
      console.warn(`[server] Warning: environment variable ${key} is not set`);
    }
  }
};

let server = null;
let isShuttingDown = false;

const shutdown = async (signal, exitCode = 0) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[server] Received ${signal}. Shutting down gracefully...`);

  const forceTimer = setTimeout(() => {
    console.error('[server] Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceTimer.unref();

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
        server.closeIdleConnections?.();
      });
      console.log('[server] HTTP server closed');
    }

    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log('[server] MongoDB connection closed');
    }
  } catch (err) {
    console.error('[server] Error during shutdown:', err.message);
    exitCode = 1;
  } finally {
    clearTimeout(forceTimer);
    process.exit(exitCode);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM', 0));
process.on('SIGINT', () => shutdown('SIGINT', 0));

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
  shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (err) => {
  console.error('[server] Uncaught exception:', err);
  shutdown('uncaughtException', 1);
});

const start = async () => {
  warnMissingEnv();

  try {
    await connectDB();
    server = app.listen(PORT, () => {
      console.log(`[server] running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
    });
    server.on('error', async (err) => {
      console.error('[server] HTTP server error:', err.message);
      try {
        if (mongoose.connection.readyState !== 0) {
          await mongoose.connection.close();
        }
      } catch (closeErr) {
        console.error('[server] Error closing MongoDB connection:', closeErr.message);
      } finally {
        process.exit(1);
      }
    });
  } catch (err) {
    console.error('[server] Startup failed:', err.message);
    process.exit(1);
  }
};

start();
