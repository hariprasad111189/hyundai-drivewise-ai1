import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { getSupabaseAdmin, isSupabaseConfigured } from '../config/supabase.js';
import type { HealthData, ReadyCheckStatus, ReadyData } from '../types/api.js';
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

async function checkDatabase(): Promise<ReadyCheckStatus> {
  if (!isSupabaseConfigured()) {
    return 'not_configured';
  }

  try {
    const { error } = await getSupabaseAdmin().from('vehicles').select('id').limit(1);
    return error ? 'error' : 'ok';
  } catch {
    return 'error';
  }
}

export function getHealth(_req: Request, res: Response): void {
  sendSuccess(res, baseHealth());
}

export async function getReady(_req: Request, res: Response): Promise<void> {
  const database = await checkDatabase();

  const data: ReadyData = {
    ...baseHealth(),
    checks: {
      database,
      gemini: 'not_configured',
    },
  };

  sendSuccess(res, data);
}
