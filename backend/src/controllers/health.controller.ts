import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { getSupabaseAdmin, isSupabaseConfigured } from '../config/supabase.js';
import { getEmbeddingClient } from '../services/embeddings/embedding.client.js';
import type { HealthData, ReadyCheckStatus, ReadyData } from '../types/api.js';
import { sendSuccess } from '../utils/response.js';

const SERVICE_NAME = 'drivewise-api';
const SERVICE_VERSION = '0.1.0';
const GEMINI_CACHE_TTL_MS = 5 * 60 * 1000;

let cachedGeminiCheck: { status: ReadyCheckStatus; checkedAt: number } | null = null;
let inFlightGeminiCheck: Promise<ReadyCheckStatus> | null = null;

export function resetGeminiReadyCacheForTest(): void {
  cachedGeminiCheck = null;
  inFlightGeminiCheck = null;
}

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

async function checkGemini(): Promise<ReadyCheckStatus> {
  if (!env.GEMINI_API_KEY) {
    return 'not_configured';
  }

  const now = Date.now();
  if (cachedGeminiCheck && now - cachedGeminiCheck.checkedAt < GEMINI_CACHE_TTL_MS) {
    return cachedGeminiCheck.status;
  }

  if (inFlightGeminiCheck) {
    return inFlightGeminiCheck;
  }

  inFlightGeminiCheck = (async () => {
    try {
      await getEmbeddingClient().embedQuery('ping');
      cachedGeminiCheck = { status: 'ok', checkedAt: Date.now() };
      return 'ok' as const;
    } catch {
      cachedGeminiCheck = { status: 'error', checkedAt: Date.now() };
      return 'error' as const;
    } finally {
      inFlightGeminiCheck = null;
    }
  })();

  return inFlightGeminiCheck;
}

export function getHealth(_req: Request, res: Response): void {
  sendSuccess(res, baseHealth());
}

export async function getReady(_req: Request, res: Response): Promise<void> {
  const [database, gemini] = await Promise.all([checkDatabase(), checkGemini()]);

  const data: ReadyData = {
    ...baseHealth(),
    checks: {
      database,
      gemini,
    },
  };

  sendSuccess(res, data);
}
