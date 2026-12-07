import { GoogleGenAI, Type, type Schema } from '@google/genai';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { redactSensitiveText } from '../../utils/redact.js';
import type { GeneratedAnswerPayload, HistoryTurn, QueryIntent } from '../rag/types.js';
import { DRIVEWISE_SYSTEM_PROMPT } from './prompts.js';

export type ChatErrorCode =
  | 'AI_CONFIG_ERROR'
  | 'AI_RATE_LIMITED'
  | 'AI_TIMEOUT'
  | 'AI_INVALID_RESPONSE'
  | 'AI_GENERATION_FAILED';

export class AiGenerationError extends Error {
  readonly code: ChatErrorCode;
  readonly permanent: boolean;
  readonly cause?: unknown;

  constructor(code: ChatErrorCode, message: string, permanent: boolean, cause?: unknown) {
    super(message);
    this.name = 'AiGenerationError';
    this.code = code;
    this.permanent = permanent;
    this.cause = cause;
  }
}

export interface GenAiChatSdk {
  models: {
    generateContent: (params: {
      model: string;
      contents: unknown;
      config?: {
        systemInstruction?: string;
        responseMimeType?: string;
        responseSchema?: Schema;
        temperature?: number;
        abortSignal?: AbortSignal;
      };
    }) => Promise<{
      text?: string;
    }>;
  };
}

export type RewriteQueryOutput = {
  rewritten_query: string;
  detected_models: string[];
  unknown_models: string[];
  intent: QueryIntent;
  asks_price_or_warranty: boolean;
};

const REWRITE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    rewritten_query: { type: Type.STRING },
    detected_models: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    unknown_models: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    intent: {
      type: Type.STRING,
      enum: [
        'feature_list',
        'spec_lookup',
        'comparison',
        'variant_comparison',
        'recommendation',
        'general_education',
        'out_of_scope',
      ],
    },
    asks_price_or_warranty: { type: Type.BOOLEAN },
  },
  required: [
    'rewritten_query',
    'detected_models',
    'unknown_models',
    'intent',
    'asks_price_or_warranty',
  ],
};

const ANSWER_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    answer_markdown: { type: Type.STRING },
    claims: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          source_ids: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['text', 'source_ids'],
      },
    },
    evidence_status: {
      type: Type.STRING,
      enum: ['documented', 'partial', 'not_found'],
    },
    missing_information: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    follow_up_suggestions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    question_type: { type: Type.STRING },
  },
  required: [
    'answer_markdown',
    'claims',
    'evidence_status',
    'missing_information',
    'follow_up_suggestions',
    'question_type',
  ],
};

function extractStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const record = error as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  const msg = record.message;
  if (typeof msg === 'string') {
    const match = /\b(400|401|403|404|429|500|502|503|504)\b/.exec(msg);
    if (match) return Number(match[1]);
  }
  return undefined;
}

function classifyChatError(error: unknown): AiGenerationError {
  if (error instanceof AiGenerationError) return error;

  const status = extractStatusCode(error);
  const raw = error instanceof Error ? error.message : String(error);
  const safeMessage = redactSensitiveText(raw);

  if (status === 429 || /RESOURCE_EXHAUSTED|rate limit/i.test(safeMessage)) {
    return new AiGenerationError('AI_RATE_LIMITED', 'AI service rate limit exceeded', false, error);
  }
  if (/timed out|AbortError|timeout/i.test(safeMessage)) {
    return new AiGenerationError('AI_TIMEOUT', 'AI generation timed out', false, error);
  }
  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED/i.test(safeMessage)
  ) {
    return new AiGenerationError('AI_CONFIG_ERROR', 'Gemini API authentication failed', true, error);
  }
  if (status === 400 || status === 404 || /INVALID_ARGUMENT|NOT_FOUND/i.test(safeMessage)) {
    return new AiGenerationError(
      'AI_GENERATION_FAILED',
      `Gemini generation request rejected: ${safeMessage}`,
      true,
      error,
    );
  }
  return new AiGenerationError('AI_GENERATION_FAILED', safeMessage, false, error);
}

export type ChatGeneratorOptions = {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
  sdk?: GenAiChatSdk;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
};

export class GeminiChatGenerator {
  readonly model: string;
  private readonly apiKey: string | undefined;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly randomFn: () => number;
  private sdk: GenAiChatSdk | null;

  constructor(options: ChatGeneratorOptions = {}) {
    this.apiKey = options.apiKey ?? env.GEMINI_API_KEY;
    this.model = options.model ?? env.GEMINI_CHAT_MODEL;
    this.timeoutMs = options.timeoutMs ?? env.GENERATION_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? 2;
    this.sleepFn =
      options.sleep ??
      ((ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }));
    this.randomFn = options.random ?? Math.random;
    this.sdk = options.sdk ?? null;
  }

  private getSdk(): GenAiChatSdk {
    if (this.sdk) return this.sdk;
    if (!this.apiKey) {
      throw new AiGenerationError('AI_CONFIG_ERROR', 'GEMINI_API_KEY is not configured', true);
    }
    this.sdk = new GoogleGenAI({ apiKey: this.apiKey }) as unknown as GenAiChatSdk;
    return this.sdk;
  }

  async generateStructuredJson<T>(params: {
    systemInstruction: string;
    contents: unknown;
    responseSchema: Schema;
    temperature: number;
  }): Promise<T> {
    const sdk = this.getSdk();

    let lastError: AiGenerationError | null = null;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const controller = new AbortController();
      const timeoutHandle = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          controller.signal.addEventListener(
            'abort',
            () => reject(new Error(`Gemini generation timed out after ${this.timeoutMs}ms`)),
            { once: true },
          );
        });

        const response = await Promise.race([
          sdk.models.generateContent({
            model: this.model,
            contents: params.contents,
            config: {
              systemInstruction: params.systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: params.responseSchema,
              temperature: params.temperature,
              abortSignal: controller.signal,
            },
          }),
          timeoutPromise,
        ]);

        const rawText = response.text?.trim();
        if (!rawText) {
          throw new AiGenerationError(
            'AI_INVALID_RESPONSE',
            'Empty response from Gemini',
            false,
          );
        }
        try {
          return JSON.parse(rawText) as T;
        } catch (parseErr) {
          throw new AiGenerationError(
            'AI_INVALID_RESPONSE',
            'Gemini returned invalid JSON output',
            false,
            parseErr,
          );
        }
      } catch (error) {
        const classified = classifyChatError(error);
        lastError = classified;

        if (classified.permanent || attempt >= this.maxRetries) {
          throw classified;
        }

        const delayMs = Math.round(
          Math.min(15_000, 1_000 * 2 ** attempt) * (0.75 + this.randomFn() * 0.5),
        );
        logger.warn(
          { attempt: attempt + 1, delayMs, code: classified.code },
          'Retrying Gemini chat generation',
        );
        await this.sleepFn(delayMs);
      } finally {
        clearTimeout(timeoutHandle);
      }
    }

    throw lastError ?? new AiGenerationError('AI_GENERATION_FAILED', 'Generation failed', false);
  }

  async rewriteFollowUpQuery(input: {
    message: string;
    history: HistoryTurn[];
  }): Promise<RewriteQueryOutput> {
    const historyLines = input.history
      .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.content.slice(0, 400)}`)
      .join('\n');

    const prompt = [
      'Rewrite the latest user question into a standalone search query for Hyundai vehicle brochures.',
      'Known brochure model slugs: alcazar, creta, i20, aura.',
      'Put any other car model names mentioned by the user into unknown_models.',
      'Do not answer the question; return JSON only.',
      historyLines ? `\nRecent conversation:\n${historyLines}` : '',
      `\nLatest user question: ${input.message}`,
    ].join('\n');

    const parsed = await this.generateStructuredJson<RewriteQueryOutput>({
      systemInstruction:
        'You analyze automotive user queries and rewrite follow-ups into standalone search queries.',
      contents: prompt,
      responseSchema: REWRITE_RESPONSE_SCHEMA,
      temperature: 0,
    });

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.rewritten_query !== 'string' ||
      !Array.isArray(parsed.detected_models)
    ) {
      throw new AiGenerationError(
        'AI_INVALID_RESPONSE',
        'Gemini rewrite response did not match the expected schema',
        false,
      );
    }

    return parsed;
  }

  async generateGroundedAnswer(input: {
    history: HistoryTurn[];
    groundedUserTurn: string;
  }): Promise<GeneratedAnswerPayload> {
    const contents = [
      ...input.history.map((turn) => ({
        role: turn.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: turn.content }],
      })),
      {
        role: 'user',
        parts: [{ text: input.groundedUserTurn }],
      },
    ];

    const parsed = await this.generateStructuredJson<GeneratedAnswerPayload>({
      systemInstruction: DRIVEWISE_SYSTEM_PROMPT,
      contents,
      responseSchema: ANSWER_RESPONSE_SCHEMA,
      temperature: 0.2,
    });

    const validEvidenceStatus =
      parsed?.evidence_status === 'documented' ||
      parsed?.evidence_status === 'partial' ||
      parsed?.evidence_status === 'not_found';

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.answer_markdown !== 'string' ||
      !Array.isArray(parsed.claims) ||
      !validEvidenceStatus
    ) {
      throw new AiGenerationError(
        'AI_INVALID_RESPONSE',
        'Gemini structured answer did not match the expected schema',
        false,
      );
    }

    return parsed;
  }
}

let defaultGenerator: GeminiChatGenerator | null = null;

export function getChatGenerator(): GeminiChatGenerator {
  if (!defaultGenerator) {
    defaultGenerator = new GeminiChatGenerator();
  }
  return defaultGenerator;
}
