import { Types } from 'mongoose';
import { CoursePublishStatus } from '@openlms/types';
import { CourseRepository } from './course.repository';

describe('CourseRepository', () => {
  const tenantId = new Types.ObjectId().toHexString();

  it('builds tenant-scoped catalog queries with pagination and search filters', async () => {
    const execMock = jest.fn().mockResolvedValue([{ slug: 'course-1' }]);
    const limitMock = jest.fn().mockReturnValue({ lean: () => ({ exec: execMock }) });
    const skipMock = jest.fn().mockReturnValue({ limit: limitMock });
    const sortMock = jest.fn().mockReturnValue({ skip: skipMock });
    const selectMock = jest.fn().mockReturnValue({ sort: sortMock });

    const courseModelMock: any = {
      find: jest.fn().mockReturnValue({ select: selectMock }),
      countDocuments: jest.fn().mockResolvedValue(1),
    };

    const repo = new CourseRepository(courseModelMock, {} as any, {} as any);
    const result = await repo.findPublicCatalog(tenantId, {
      category: 'Management',
      search: 'leadership',
      page: 2,
      limit: 10,
    });

    expect(courseModelMock.find).toHaveBeenCalledWith(
      expect.objectContaining({
        status: CoursePublishStatus.PUBLISHED,
        category: 'Management',
        $or: expect.any(Array),
      }),
    );
    expect(skipMock).toHaveBeenCalledWith(10);
    expect(limitMock).toHaveBeenCalledWith(10);
    expect(result).toEqual({ items: [{ slug: 'course-1' }], total: 1 });
  });
});
