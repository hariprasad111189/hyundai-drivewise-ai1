# RAG & Embedding Pipeline Verification (Module 6)

Verified against the official Google Gemini API documentation (`https://ai.google.dev/gemini-api/docs/embeddings`) and the installed `@google/genai` SDK (`v3.7.0`).

## 1. Verified Embedding Model
- **Model ID:** `gemini-embedding-001` (configured via `GEMINI_EMBEDDING_MODEL`).
- **Availability:** Available directly to Gemini API-key users (Google AI Studio).
- **Deprecated models avoided:** Legacy `text-embedding-004` and `embedding-001` are deprecated/retired and return `404 Not Found`.

## 2. Official SDK & Method Signatures
- **Package:** `@google/genai` (`^3.7.0`) — replaces deprecated `@google/generative-ai`.
- **Initialization:** `new GoogleGenAI({ apiKey })`.
- **Method:** `ai.models.embedContent(params: EmbedContentParameters): Promise<EmbedContentResponse>`
  - `model`: `string` (from `GEMINI_EMBEDDING_MODEL`)
  - `contents`: `string | string[]` (`ContentListUnion` — supports single text or batch array of texts, returning `response.embeddings` in matching order)
  - `config`: `EmbedContentConfig`
    - `outputDimensionality`: `number` (`768`)
    - `taskType`: `'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY'`
    - `abortSignal`: `AbortSignal` (used for 30s per-request timeout)

## 3. Output Dimensionality & L2 Normalization
- **Supported dimensions:** `gemini-embedding-001` uses Matryoshka Representation Learning (MRL) with native `3072` dimensions and recommended truncated sizes `768`, `1536`, or `3072`.
- **Selected dimension:** `768` (`EMBEDDING_DIMENSIONS=768`), matching `public.document_chunks.embedding vector(768)` and `match_chunks` / `hybrid_search_chunks` SQL functions.
- **L2 Normalization Decision:** **REQUIRED.** Official Gemini docs specify that `gemini-embedding-001` only auto-normalizes at full `3072` dimensions; truncated outputs (`< 3072`, including `768`) are **not** pre-normalized. Therefore, every 768-d vector returned for chunks and queries is L2-normalized (`v / ||v||_2`) before validation/storage/querying so pgvector cosine distance (`<=>`) is accurate.

## 4. Task Types
- **Document chunks:** `RETRIEVAL_DOCUMENT`
- **Search queries:** `RETRIEVAL_QUERY`

## 5. Input Limits & Batching
- **Max input size:** `2,048` tokens per text input for `gemini-embedding-001`.
- **Safety guard:** Inputs exceeding `7,500` characters (~1,875–2,000 tokens conservatively) are safely truncated at a word boundary with a warning log (never silently dropped).
- **Batch size:** `embedContent` accepts `contents: string[]` (REST inline batch limit is up to 100 items); `EMBEDDING_BATCH_SIZE` defaults to `20`.

## 6. Free-Tier Rate Limits & Resilience
- **Free-tier baseline (Google AI Studio):** ~`100 RPM`, `30,000 TPM`, `1,000 RPD` (subject to load; `429 RESOURCE_EXHAUSTED` when exceeded).
- **Default pacing:** `EMBEDDING_REQUESTS_PER_MINUTE=60` via an in-process token-bucket limiter, `EMBEDDING_MAX_RETRIES=5` with exponential backoff + jitter (honoring `Retry-After`), and `30s` per-request timeout.
