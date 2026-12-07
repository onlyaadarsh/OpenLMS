export const config = () => ({
  google: {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
  },
  CLIENT_PAGE: process.env.CLIENT_HOMEPAGE ?? process.env.HOST_NAME,
  STORAGE: process.env.STORAGE_PROVIDER ?? null,
  JWT_SECRET_KEY: process.env.JWT_SECRET_KEY ?? 'default_jwt_secret_key',
  JWT_EXPIRATION_TIME: process.env.JWT_EXPIRATION_TIME ?? '3600s',
  LOCAL_UPLOAD_PATH: process.env.LOCAL_UPLOAD_PATH || 'uploads',
  AWS: {
    AWS_REGION: process.env.AWS_REGION,
    AWS_BUCKET_NAME: process.env.AWS_BUCKET_NAME,
  },
});
