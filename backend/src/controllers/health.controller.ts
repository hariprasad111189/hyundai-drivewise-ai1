import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import type { HealthData, ReadyData } from '../types/api.js';
import { sendSuccess } from '../utils/response.js';

const SERVICE_NAME = 'drivewise-api';
const SERVICE_VERSION = '0.1.0';

function baseHealth(): HealthData {
  return {
    status: 'ok',
    service: SERVICE_NAME,
    version: SERVICE_VERSION,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
  };
}

export function getHealth(_req: Request, res: Response): void {
  sendSuccess(res, baseHealth());
}

export function getReady(_req: Request, res: Response): void {
  const data: ReadyData = {
    ...baseHealth(),
    checks: {
      database: 'not_configured',
      gemini: 'not_configured',
    },
  };
  sendSuccess(res, data);
}
