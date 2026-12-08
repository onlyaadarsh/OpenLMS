import { describe, expect, it } from 'vitest';
import { LessonType } from '@openlms/types';
import { formatLessonTypeLabel } from '../lesson-format';

describe('formatLessonTypeLabel', () => {
  it('maps internal LessonType slugs to user-friendly labels', () => {
    expect(formatLessonTypeLabel(LessonType.RICH)).toBe('Interactive');
    expect(formatLessonTypeLabel(LessonType.CODING)).toBe('Coding');
    expect(formatLessonTypeLabel(LessonType.VIDEO)).toBe('Video');
    expect(formatLessonTypeLabel(LessonType.DOCUMENT)).toBe('Document');
    expect(formatLessonTypeLabel(LessonType.LIVE)).toBe('Live Session');
  });

  it('handles empty and custom type strings cleanly', () => {
    expect(formatLessonTypeLabel('')).toBe('Lesson');
    expect(formatLessonTypeLabel(undefined)).toBe('Lesson');
    expect(formatLessonTypeLabel('case_study')).toBe('Case study');
  });
});
