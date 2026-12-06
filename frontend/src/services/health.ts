import { apiFetch } from './api';

export interface HealthData {
  status: string;
  service: string;
  version: string;
  uptimeSeconds: number;
  timestamp: string;
  environment: string;
}

export function fetchHealth(): Promise<HealthData> {
  return apiFetch<HealthData>('/api/health');
}
