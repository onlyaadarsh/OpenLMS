import * as Winston from 'winston';

import { utilities as nestWinstonModuleUtilities } from 'nest-winston';

export const logger = Winston.createLogger({
  level: 'debug',
  format: Winston.format.json(),
  transports: [
    // new Winston.transports.Console(),
    new Winston.transports.File({ filename: 'log/error.log', level: 'error' }),
    new Winston.transports.File({
      filename: 'log/info.log',
      level: 'info',
    }),
    new Winston.transports.File({
      filename: 'log/debug.log',
      level: 'debug',
    }),
    new Winston.transports.File({
      filename: 'log/combine.log',
    }),
  ],
});

if (process.env.NODE_ENV !== 'production') {
  logger.add(
    new Winston.transports.Console({
      format: Winston.format.combine(
        Winston.format.timestamp(),
        Winston.format.ms(),
        nestWinstonModuleUtilities.format.nestLike('The Coder', {
          colors: true,
          prettyPrint: true,
        }),
      ),
    }),
  );
}
