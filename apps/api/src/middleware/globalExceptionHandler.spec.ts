import { ForbiddenException } from '@nestjs/common';
import { GlobalExceptionFilter } from './globalExceptionHandler.middleware';

describe('GlobalExceptionFilter', () => {
  it('flattens NestJS HttpException object responses into a string message', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host: any = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
      }),
    };

    const filter = new GlobalExceptionFilter();
    filter.catch(
      new ForbiddenException('Purchase this course to unlock this lesson'),
      host,
    );

    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith({
      statusCode: 403,
      message: 'Purchase this course to unlock this lesson',
      error: 'Forbidden',
    });
  });
});
