import { LessonType } from '@openlms/types';

const LESSON_TYPE_LABELS: Record<string, string> = {
  [LessonType.RICH]: 'Interactive',
  [LessonType.CODING]: 'Coding',
  [LessonType.VIDEO]: 'Video',
  [LessonType.ARTICLE]: 'Article',
  [LessonType.DOCUMENT]: 'Document',
  [LessonType.QUIZ]: 'Quiz',
  [LessonType.ASSIGNMENT]: 'Assignment',
  [LessonType.AUDIO]: 'Audio',
  [LessonType.LIVE]: 'Live Session',
};

/**
 * Maps internal lesson format slugs into clear, user-facing labels.
 */
export function formatLessonTypeLabel(type?: string | null): string {
  const normalized = String(type || '')
    .toLowerCase()
    .trim();
  if (!normalized) return 'Lesson';
  if (LESSON_TYPE_LABELS[normalized]) {
    return LESSON_TYPE_LABELS[normalized];
  }
  return (
    normalized.charAt(0).toUpperCase() +
    normalized.slice(1).replace(/_/g, ' ')
  );
}
