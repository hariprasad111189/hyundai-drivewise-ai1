export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  retryable?: boolean;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorBody;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface HealthData {
  status: 'ok';
  service: string;
  version: string;
  uptimeSeconds: number;
  timestamp: string;
  environment: string;
}

export type ReadyCheckStatus = 'ok' | 'not_configured' | 'error';

export interface ReadyData extends HealthData {
  checks: {
    database: ReadyCheckStatus;
    gemini: ReadyCheckStatus;
  };
}
