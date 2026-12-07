import { Injectable } from '@nestjs/common';
import { CreatePreparationDto } from './dto/create-preparation.dto';
import { UpdatePreparationDto } from './dto/update-preparation.dto';

@Injectable()
export class PreparationService {
  create(createPreparationDto: CreatePreparationDto) {
    return 'This action adds a new preparation';
  }

  findAll() {
    return `This action returns all preparation`;
  }

  findOne(id: number) {
    return `This action returns a #${id} preparation`;
  }

  update(id: number, updatePreparationDto: UpdatePreparationDto) {
    return `This action updates a #${id} preparation`;
  }

  remove(id: number) {
    return `This action removes a #${id} preparation`;
  }
}
