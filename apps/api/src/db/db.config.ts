import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MongooseModuleOptions,
  MongooseOptionsFactory,
} from '@nestjs/mongoose';
import mongoose from 'mongoose';

@Injectable()
export class MongooseDBConnectionService implements MongooseOptionsFactory {
  constructor(private config: ConfigService) {}
  createMongooseOptions():
    | MongooseModuleOptions
    | Promise<MongooseModuleOptions> {
    const userName = this.config.get('database.userName');
    const dbName = this.config.get('database.dbName');
    const host = this.config.get('database.host');
    const password = this.config.get('database.password');
    const env = this.config.get('NODE_ENV');
    console.log('db', userName, dbName, host, password, env);

    const uri =
      env === 'production'
        ? `mongodb+srv://${userName}:${password}@${host}/${dbName}?retryWrites=true&w=majority&appName=Cluster0`
        : 'mongodb://localhost:27017/theCoder?directConnection=true';

    const mongooseOptions: MongooseModuleOptions = {
      uri,
    };
    mongoose.connection.on('open', () => {
      console.log('Connection open');
    });

    return mongooseOptions;
  }
}
