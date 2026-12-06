export type ChunkPageInput = {
  pageNumber: number;
  text: string;
  isEmpty: boolean;
};

export type ChunkContext = {
  displayName: string;
  vehicleModel: string | null;
  modelYear: number | null;
  category: string;
};

export type DocumentChunkDraft = {
  chunkIndex: number;
  pageStart: number;
  pageEnd: number;
  content: string;
  tokenEstimate: number;
  variant: string | null;
};

export type ChunkerOptions = {
  chunkSize?: number;
  chunkOverlap?: number;
  variantTokens?: string[];
};

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function buildHeader(ctx: ChunkContext, pageNumber: number): string {
  const modelPart = [ctx.vehicleModel, ctx.modelYear].filter(Boolean).join(' ').trim();
  return `[${ctx.displayName} | ${modelPart || 'unknown model'} | ${ctx.category} | page ${pageNumber}]`;
}

function splitBlocks(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);
}

function isTableLikeBlock(block: string): boolean {
  const lines = block.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length < 2) return false;

  const tabLines = lines.filter((line) => line.includes('\t')).length;
  if (tabLines >= Math.ceil(lines.length * 0.5)) return true;

  const shortKv = lines.filter((line) => {
    if (line.includes('\t')) return true;
    return /^[^:\n]{1,40}:\s+\S+/.test(line) || /\s{2,}\S+/.test(line);
  }).length;

  return shortKv >= Math.ceil(lines.length * 0.6);
}

function splitTableAtRows(block: string, maxSize: number): string[] {
  const lines = block.split('\n');
  if (block.length <= maxSize) return [block];

  const header = lines[0] ?? '';
  const rows = lines.slice(1);
  const parts: string[] = [];
  let current = [header];

  for (const row of rows) {
    const candidate = [...current, row].join('\n');
    if (candidate.length > maxSize && current.length > 1) {
      parts.push(current.join('\n'));
      current = [header, row];
    } else {
      current.push(row);
    }
  }
  if (current.length > 0) {
    parts.push(current.join('\n'));
  }
  return parts;
}

function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?\n]+[.!?]?(?:\s+|$)|.+/g);
  return parts?.map((p) => p.trim()).filter(Boolean) ?? [text];
}

function packBlocks(
  blocks: string[],
  chunkSize: number,
  overlap: number,
): string[] {
  const chunks: string[] = [];
  let current = '';

  const pushCurrent = () => {
    if (current.trim()) chunks.push(current.trim());
    current = '';
  };

  for (const block of blocks) {
    if (isTableLikeBlock(block)) {
      pushCurrent();
      const tableParts = splitTableAtRows(block, chunkSize * 2);
      for (const part of tableParts) {
        chunks.push(part.trim());
      }
      continue;
    }

    if (block.length > chunkSize) {
      pushCurrent();
      const sentences = splitSentences(block);
      let piece = '';
      for (const sentence of sentences) {
        if (!piece) {
          piece = sentence;
          continue;
        }
        if (`${piece} ${sentence}`.length <= chunkSize) {
          piece = `${piece} ${sentence}`;
        } else {
          chunks.push(piece.trim());
          const overlapText =
            overlap > 0 ? piece.slice(Math.max(0, piece.length - overlap)) : '';
          piece = overlapText ? `${overlapText.trim()} ${sentence}` : sentence;
        }
      }
      if (piece.trim()) chunks.push(piece.trim());
      continue;
    }

    if (!current) {
      current = block;
      continue;
    }

    if (`${current}\n\n${block}`.length <= chunkSize) {
      current = `${current}\n\n${block}`;
    } else {
      const overlapText =
        overlap > 0 ? current.slice(Math.max(0, current.length - overlap)) : '';
      chunks.push(current.trim());
      current = overlapText ? `${overlapText.trim()}\n\n${block}` : block;
      if (current.length > chunkSize) {
        chunks.push(current.trim());
        current = '';
      }
    }
  }

  pushCurrent();
  return chunks;
}

function detectVariant(content: string, tokens: string[]): string | null {
  const lower = content.toLowerCase();
  for (const token of tokens) {
    const t = token.trim().toLowerCase();
    if (t && lower.includes(t)) return token;
  }
  return null;
}

/**
 * Chunk page text. Chunks NEVER cross page boundaries so citations stay exact.
 */
export function chunkPages(
  pages: ChunkPageInput[],
  context: ChunkContext,
  options: ChunkerOptions = {},
): DocumentChunkDraft[] {
  const chunkSize = options.chunkSize ?? 1200;
  const chunkOverlap = options.chunkOverlap ?? 150;
  const variantTokens = options.variantTokens ?? [];

  const drafts: DocumentChunkDraft[] = [];
  let chunkIndex = 0;

  for (const page of pages) {
    if (page.isEmpty || !page.text.trim()) continue;

    const blocks = splitBlocks(page.text);
    const packed = packBlocks(blocks, chunkSize, chunkOverlap);
    const header = buildHeader(context, page.pageNumber);

    for (const body of packed) {
      const content = `${header}\n${body}`;
      drafts.push({
        chunkIndex,
        pageStart: page.pageNumber,
        pageEnd: page.pageNumber,
        content,
        tokenEstimate: estimateTokens(content),
        variant: detectVariant(body, variantTokens),
      });
      chunkIndex += 1;
    }
  }

  return drafts;
}
