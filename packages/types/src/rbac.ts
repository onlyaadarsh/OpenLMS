export enum Permission {
  COURSE_READ = 'course.read',
  COURSE_CREATE = 'course.create',
  COURSE_DELETE = 'course.delete',
  COURSE_REVIEW = 'course.review',
}

export enum Role {
  USER = 'USER',
  CREATOR = 'CREATOR',
  REVIEWER = 'REVIEWER',
}

export const RolePermissions: Record<Role, Permission[]> = {
  [Role.USER]: [Permission.COURSE_READ],
  [Role.CREATOR]: [
    Permission.COURSE_READ,
    Permission.COURSE_CREATE,
    Permission.COURSE_DELETE,
  ],
  [Role.REVIEWER]: [Permission.COURSE_READ, Permission.COURSE_REVIEW],
};
