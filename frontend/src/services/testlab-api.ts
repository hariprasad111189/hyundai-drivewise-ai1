import { apiFetch } from './api';
import type { EvidenceStatus } from './chat-api';

export type TestLabCaseDefinition = {
  id: string;
  title: string;
  category: string;
  question: string;
  expectation: string;
};

export type TestLabCaseResult = {
  caseId: string;
  title: string;
  category: string;
  question: string;
  status: 'pass' | 'fail' | 'skipped';
  reasons: string[];
  evidenceStatus: EvidenceStatus | null;
  answerPreview: string;
  citationsChecked: number;
  traceSummary: {
    rewrittenQuery: string;
    detectedModels: string[];
    retrievedCount: number;
    bestSimilarity: number;
    chatModel: string;
  } | null;
  latencyMs: number;
};

export type TestLabRunRow = {
  id: string;
  owner_id: string;
  status: 'running' | 'completed' | 'failed';
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  results: TestLabCaseResult[];
  created_at: string;
  finished_at: string | null;
};

export function fetchTestLabCases(): Promise<{ items: TestLabCaseDefinition[] }> {
  return apiFetch('/api/test-lab/cases');
}

export function runTestLabSuiteApi(body: {
  caseIds?: string[];
  custom?: { question: string; expectRefusal: boolean };
}): Promise<{ item: TestLabRunRow }> {
  return apiFetch(
    '/api/test-lab/run',
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    180_000,
  );
}

export function listTestLabRuns(
  page = 1,
  pageSize = 20,
): Promise<{ items: TestLabRunRow[]; page: number; pageSize: number; total: number }> {
  return apiFetch(`/api/test-lab/runs?page=${page}&pageSize=${pageSize}`);
}

export function fetchTestLabRun(id: string): Promise<{ item: TestLabRunRow }> {
  return apiFetch(`/api/test-lab/runs/${id}`);
}
