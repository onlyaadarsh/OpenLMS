import { Module } from '@nestjs/common';
import { MongooseDBConnectionService } from './db.config';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';

@Module({
  imports: [
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useClass: MongooseDBConnectionService,
    }),
  ],
  exports: [MongooseModule],
})
export class DatabaseModule {}
