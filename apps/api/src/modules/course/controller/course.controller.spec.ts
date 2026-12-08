import { Test, TestingModule } from '@nestjs/testing';
import { PermissionGuard } from 'src/modules/common/guards/permission.guard';
import { TenantGuard } from 'src/modules/common/guards/tenant.guard';
import { RequestContext } from 'src/modules/common/context/requestContext';
import { JwtAuthGuard } from 'src/modules/auth/strategy/authGard';
import { CourseService } from '../service/course.service';
import { CourseController } from './course.controller';

describe('CourseController', () => {
  let controller: CourseController;
  const mockCourseService = {
    listPublicCatalog: jest.fn().mockResolvedValue({ items: [], pagination: {} }),
    getPublicCourseBySlug: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CourseController],
      providers: [
        { provide: CourseService, useValue: mockCourseService },
        {
          provide: RequestContext,
          useValue: { get: jest.fn().mockReturnValue('tenant-1') },
        },
      ],
    })
      .overrideGuard(TenantGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(PermissionGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<CourseController>(CourseController);
  });

  it('delegates public catalog queries to CourseService with active tenant', async () => {
    await controller.listPublicCatalog('Management', undefined, undefined, '1', '10');
    expect(mockCourseService.listPublicCatalog).toHaveBeenCalledWith('tenant-1', {
      category: 'Management',
      search: undefined,
      accessType: undefined,
      page: 1,
      limit: 10,
    });
  });
});
