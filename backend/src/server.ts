import { env } from './config/env.js';
import { createApp } from './app.js';
import { startDocumentWorker, stopDocumentWorker } from './jobs/document-worker.js';
import { verifyEmbeddingVectorDimension } from './services/embeddings/embedding.service.js';
import { logger } from './utils/logger.js';

const app = createApp(env);

const server = app.listen(env.PORT, '0.0.0.0', () => {
  logger.info(
    {
      port: env.PORT,
      environment: env.NODE_ENV,
      frontendUrl: env.FRONTEND_URL,
    },
    `DriveWise API listening on 0.0.0.0:${env.PORT}`,
  );

  void verifyEmbeddingVectorDimension();
  void startDocumentWorker();
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down gracefully');
  await stopDocumentWorker();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
