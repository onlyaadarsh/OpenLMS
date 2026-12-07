import { Module } from '@nestjs/common';
import { CreatorController } from './creator.controller';
import { CreatorService } from './creator.service';
import { MongooseModule } from '@nestjs/mongoose';
import { Creator, CreatorSchema } from './schemas/creator.schema';

@Module({
  controllers: [CreatorController],
  providers: [CreatorService],
  imports: [
    MongooseModule.forFeature([{ name: Creator.name, schema: CreatorSchema }]),
  ],
})
export class CreatorModule {}
