import { Test, TestingModule } from '@nestjs/testing';
import { PreparationController } from './preparation.controller';
import { PreparationService } from './preparation.service';

describe('PreparationController', () => {
  let controller: PreparationController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PreparationController],
      providers: [PreparationService],
    }).compile();

    controller = module.get<PreparationController>(PreparationController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
