import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MongooseModuleOptions,
  MongooseOptionsFactory,
} from '@nestjs/mongoose';

@Injectable()
export class MongooseDBConnectionService implements MongooseOptionsFactory {
  constructor(private readonly config: ConfigService) {}

  createMongooseOptions():
    | MongooseModuleOptions
    | Promise<MongooseModuleOptions> {
    const directUri = this.config.get<string>('MONGODB_URI');
    const userName = this.config.get<string>('database.userName');
    const dbName = this.config.get<string>('database.dbName') || 'openlms';
    const host = this.config.get<string>('database.host');
    const password = this.config.get<string>('database.password');
    const env = this.config.get<string>('NODE_ENV');

    const uri = directUri
      ? directUri
      : env === 'production' && userName && password && host
        ? `mongodb+srv://${userName}:${password}@${host}/${dbName}?retryWrites=true&w=majority`
        : `mongodb://localhost:27017/${dbName}?directConnection=true`;

    return { uri };
  }
}
