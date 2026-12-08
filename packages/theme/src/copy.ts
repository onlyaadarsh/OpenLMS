export const DEFAULT_COPY_STRINGS: Record<string, string> = {
  'course.singular': 'Course',
  'course.plural': 'Courses',
  'chapter.singular': 'Module',
  'chapter.plural': 'Modules',
  'lesson.singular': 'Lesson',
  'lesson.plural': 'Lessons',
  'instructor.singular': 'Instructor',
  'instructor.plural': 'Instructors',
  'learner.singular': 'Learner',
  'learner.plural': 'Learners',
  'cta.enroll': 'Enroll Now',
  'cta.continue': 'Continue Learning',
  'cta.preview': 'Free Preview',
  'catalog.empty': 'No courses are published yet.',
  'certificate.title': 'Certificate of Completion',
  'checkout.submit': 'Complete Enrollment',
};

export function resolveTenantCopy(
  copyByLocale: Record<string, Record<string, string>> | undefined,
  locale = 'en',
): Record<string, string> {
  const localeOverrides = copyByLocale?.[locale] ?? copyByLocale?.en ?? {};
  return {
    ...DEFAULT_COPY_STRINGS,
    ...localeOverrides,
  };
}

export function getCopyString(
  dictionary: Record<string, string>,
  key: string,
  fallback?: string,
): string {
  return dictionary[key] ?? DEFAULT_COPY_STRINGS[key] ?? fallback ?? key;
}
