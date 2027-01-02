const http = require('http');
const app = require('./app');
const config = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const { seedRoles } = require('./utils/seedRoles');
const { seedUsers } = require('./utils/seedUsers');
const { seedTopology } = require('./utils/seedTopology');
const correlationService = require('./services/correlationService');
const { startIngestionJob, stopIngestionJob } = require('./jobs/ingestion.job');
const { initSocketServer, closeSocketServer } = require('./websocket/socketServer');

let server;
let httpServer;
let dbRetryTimer = null;

const initializeDatabaseAndServices = async (attempt = 1) => {
  if (!config.MONGODB_URI) {
    console.error('❌ Skipping database bootstrap: MONGODB_URI is not configured.');
    return;
  }

  try {
    // 1. Connect to MongoDB
    await connectDatabase();

    // 2. Idempotently seed default system roles (ADMIN, ENGINEER, VIEWER)
    await seedRoles();

    // 3. Seed system users (Admin, Engineer, Viewer)
    await seedUsers();

    // 4. Seed network topology sites and devices
    await seedTopology();

    // 5. Correlate any unlinked historical alarms
    const unlinkedResult = await correlationService.processUnlinkedAlarms();
    if (unlinkedResult.processedCount > 0) {
      console.log(
        `🔗 Correlated ${unlinkedResult.processedCount} unlinked alarms on startup (${unlinkedResult.createdCount} events created, ${unlinkedResult.updatedCount} updated).`
      );
    }

    // 6. Start periodic background ingestion scheduler
    startIngestionJob();
    console.log('✅ App360 database services and ingestion scheduler initialized.');
  } catch (error) {
    console.error(`❌ Database initialization error (attempt ${attempt}):`, error.message);
    if (attempt < 5) {
      const delayMs = Math.min(15000, attempt * 3000);
      console.log(`⏳ Retrying MongoDB connection in ${delayMs / 1000}s...`);
      dbRetryTimer = setTimeout(() => {
        initializeDatabaseAndServices(attempt + 1);
      }, delayMs);
    }
  }
};

const startServer = async () => {
  try {
    // Bind HTTP + Socket.IO immediately so Zoho Catalyst AppSail's 10s port check always succeeds
    httpServer = http.createServer(app);

    httpServer.on('error', (error) => {
      console.error('💥 HTTP server listener error:', error.message);
      process.exit(1);
    });

    initSocketServer(httpServer);

    server = httpServer.listen(config.PORT, config.HOST, () => {
      console.log(`=======================================================`);
      console.log(`🚀 App360 Backend running in [${config.NODE_ENV}] mode`);
      console.log(`📡 Server listening on: http://${config.HOST}:${config.PORT}`);
      console.log(`🏥 Health check endpoint: /api/health`);
      console.log(`🔐 Auth API base: /api/auth`);
      console.log(`📥 Ingestion API base: /api/ingestion`);
      console.log(`🚨 Alarms API base: /api/alarms`);
      console.log(`🔌 WebSocket real-time engine initialized on port ${config.PORT}`);
      console.log(`=======================================================`);

      initializeDatabaseAndServices();
    });
  } catch (error) {
    console.error('💥 Fatal error during server startup:', error);
    process.exit(1);
  }
};

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  console.log(`\n🛑 Received ${signal}. Gracefully shutting down App360 HTTP server...`);
  if (dbRetryTimer) {
    clearTimeout(dbRetryTimer);
    dbRetryTimer = null;
  }
  stopIngestionJob();
  await closeSocketServer();

  if (server) {
    server.close(async () => {
      console.log('✅ App360 HTTP server closed successfully.');
      await disconnectDatabase();
      process.exit(0);
    });

    // Force close if graceful shutdown takes longer than 10 seconds
    setTimeout(() => {
      console.error('⚠️ Could not close connections in time, forcefully terminating.');
      process.exit(1);
    }, 10000);
  } else {
    await disconnectDatabase();
    process.exit(0);
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason, promise) => {
  console.error('💥 Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('💥 Uncaught Exception thrown:', error);
  process.exit(1);
});

startServer();

module.exports = { app, startServer, httpServer };
