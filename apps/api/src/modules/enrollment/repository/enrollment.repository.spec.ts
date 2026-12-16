import { Types } from 'mongoose';
import { CoursePublishStatus, EnrollmentStatus } from '@openlms/types';
import { EnrollmentRepository } from './enrollment.repository';

describe('EnrollmentRepository', () => {
  it('filters published or completed courses directly inside MongoDB aggregation', async () => {
    const tenantId = new Types.ObjectId().toHexString();
    const userId = new Types.ObjectId().toHexString();

    const exec = jest.fn().mockResolvedValue([]);
    const aggregate = jest.fn().mockReturnValue({ exec });

    const repo = new EnrollmentRepository(
      { aggregate } as any,
      {} as any,
    );

    await repo.findUserEnrollmentsWithCourse(tenantId, userId);

    expect(aggregate).toHaveBeenCalledTimes(1);
    const pipeline = aggregate.mock.calls[0][0] as Array<Record<string, any>>;

    expect(pipeline[0]).toEqual({
      $match: {
        tenant_id: new Types.ObjectId(tenantId),
        user_id: new Types.ObjectId(userId),
        status: { $in: [EnrollmentStatus.ACTIVE, EnrollmentStatus.COMPLETED] },
      },
    });
    expect(pipeline[1].$lookup.from).toBe('courses');
    expect(pipeline[2]).toEqual({ $unwind: '$course_id' });
    expect(pipeline[3]).toEqual({
      $match: {
        $or: [
          { 'course_id.status': CoursePublishStatus.PUBLISHED },
          { status: EnrollmentStatus.COMPLETED },
          { progress_percent: { $gte: 100 } },
        ],
      },
    });
    expect(pipeline[4]).toEqual({ $sort: { updatedAt: -1 } });
  });
});
