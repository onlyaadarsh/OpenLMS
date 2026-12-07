import { registerAs } from '@nestjs/config';

export const dbNamespaceConfig = registerAs('database', () => ({
  host: process.env.DATABASE_HOST,
  dbName: process.env.DB_NAME,
  userName: process.env.USER_NAME,
  password: process.env.PASSWORD,
}));
