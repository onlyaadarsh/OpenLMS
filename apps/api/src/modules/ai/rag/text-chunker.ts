import { KnowledgeSourceType, LessonType } from '@openlms/types';

export interface ExtractedTextSegment {
  sourceType: KnowledgeSourceType;
  text: string;
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'is',
  'are',
  'was',
  'were',
  'to',
  'of',
  'in',
  'on',
  'for',
  'with',
  'as',
  'by',
  'this',
  'that',
  'what',
  'how',
  'why',
  'when',
  'from',
  'about',
]);

export function normalizePlainText(raw: string): string {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, ' '))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractLessonTextSegments(lesson: {
  title?: string;
  type?: string;
  content?: Record<string, any>;
}): ExtractedTextSegment[] {
  const segments: ExtractedTextSegment[] = [];
  const content = lesson.content || {};

  if (typeof content.markdown === 'string' && content.markdown.trim()) {
    const clean = normalizePlainText(content.markdown);
    if (clean) {
      segments.push({
        sourceType: KnowledgeSourceType.ARTICLE,
        text: lesson.title ? `${lesson.title}. ${clean}` : clean,
      });
    }
  }

  if (typeof content.transcript === 'string' && content.transcript.trim()) {
    const clean = normalizePlainText(content.transcript);
    if (clean) {
      segments.push({
        sourceType: KnowledgeSourceType.TRANSCRIPT,
        text: lesson.title ? `${lesson.title} transcript. ${clean}` : clean,
      });
    }
  }

  if (
    typeof content.promptMarkdown === 'string' &&
    content.promptMarkdown.trim()
  ) {
    const clean = normalizePlainText(content.promptMarkdown);
    if (clean) {
      segments.push({
        sourceType: KnowledgeSourceType.ASSIGNMENT,
        text: lesson.title ? `${lesson.title} assignment. ${clean}` : clean,
      });
    }
  }

  if (
    lesson.type === LessonType.DOCUMENT &&
    typeof content.fileName === 'string' &&
    content.fileName.trim()
  ) {
    segments.push({
      sourceType: KnowledgeSourceType.DOCUMENT,
      text: `${lesson.title || 'Workbook'}: ${content.fileName}`,
    });
  }

  if (typeof content.summary === 'string' && content.summary.trim()) {
    const clean = normalizePlainText(content.summary);
    if (clean) {
      segments.push({
        sourceType: KnowledgeSourceType.ARTICLE,
        text: `${lesson.title || 'Lesson'} overview. ${clean}`,
      });
    }
  }

  if (Array.isArray(content.blocks) && content.blocks.length > 0) {
    const blockLines: string[] = [];
    for (const block of content.blocks) {
      if (!block || typeof block !== 'object') continue;
      if (block.kind === 'heading' && block.title) {
        blockLines.push(
          [block.title, block.subtitle].filter(Boolean).join(' — '),
        );
      } else if (block.kind === 'text' && block.markdown) {
        blockLines.push(
          [block.title, normalizePlainText(block.markdown)]
            .filter(Boolean)
            .join(': '),
        );
      } else if (block.kind === 'callout' && block.body) {
        blockLines.push(
          [block.title, normalizePlainText(block.body)]
            .filter(Boolean)
            .join(': '),
        );
      } else if (block.kind === 'image' && (block.caption || block.title)) {
        blockLines.push([block.title, block.caption].filter(Boolean).join(': '));
      } else if (block.kind === 'video' && block.transcript) {
        segments.push({
          sourceType: KnowledgeSourceType.TRANSCRIPT,
          text: `${lesson.title || 'Lesson'} video. ${normalizePlainText(block.transcript)}`,
        });
      } else if (block.kind === 'quiz' && Array.isArray(block.questions)) {
        for (const q of block.questions) {
          if (q?.prompt) {
            blockLines.push(
              `Knowledge check: ${q.prompt}${q.explanation ? ` (${q.explanation})` : ''}`,
            );
          }
        }
      } else if (block.kind === 'coding' && block.promptMarkdown) {
        segments.push({
          sourceType: KnowledgeSourceType.ASSIGNMENT,
          text: `${block.title || lesson.title || 'Coding Challenge'} (${block.language || 'code'}). ${normalizePlainText(block.promptMarkdown)}`,
        });
      }
    }

    if (blockLines.length > 0) {
      segments.push({
        sourceType: KnowledgeSourceType.ARTICLE,
        text: `${lesson.title || 'Lesson'}. ${blockLines.join('. ')}`,
      });
    }
  }

  return segments;
}

export function chunkText(
  rawText: string,
  targetChars = 1800,
  overlapChars = 250,
): string[] {
  const clean = normalizePlainText(rawText);
  if (!clean) return [];
  if (clean.length <= targetChars) return [clean];

  const chunks: string[] = [];
  let cursor = 0;

  while (cursor < clean.length) {
    let end = Math.min(clean.length, cursor + targetChars);

    if (end < clean.length) {
      const sentenceBreak = clean.lastIndexOf('. ', end);
      const spaceBreak = clean.lastIndexOf(' ', end);
      if (sentenceBreak > cursor + targetChars * 0.5) {
        end = sentenceBreak + 1;
      } else if (spaceBreak > cursor + targetChars * 0.5) {
        end = spaceBreak;
      }
    }

    const slice = clean.slice(cursor, end).trim();
    if (slice) {
      chunks.push(slice);
    }

    if (end >= clean.length) break;
    cursor = Math.max(cursor + 1, end - overlapChars);
  }

  return chunks;
}

export function tokenizeKeywords(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

export function keywordOverlapScore(query: string, documentText: string): number {
  const qTokens = Array.from(new Set(tokenizeKeywords(query)));
  if (qTokens.length === 0) return 0;

  const docSet = new Set(tokenizeKeywords(documentText));
  let hits = 0;
  for (const token of qTokens) {
    if (docSet.has(token)) hits += 1;
  }
  return hits / qTokens.length;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a?.length || !b?.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
