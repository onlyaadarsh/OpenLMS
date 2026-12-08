import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ThemeRepository } from './repository/theme.repository';
import {
  ThemeConfigRecord,
  ThemeConfigSchema,
} from './schemas/theme-config.schema';
import { ThemeController } from './theme.controller';
import { ThemeService } from './theme.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ThemeConfigRecord.name, schema: ThemeConfigSchema },
    ]),
  ],
  controllers: [ThemeController],
  providers: [ThemeRepository, ThemeService],
  exports: [ThemeRepository, ThemeService],
})
export class ThemeModule {}
