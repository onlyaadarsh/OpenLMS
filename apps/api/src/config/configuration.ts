export const config = () => ({
  google: {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
  },
  CLIENT_PAGE: process.env.CLIENT_HOMEPAGE ?? process.env.HOST_NAME,
  API_PUBLIC_URL: process.env.API_PUBLIC_URL,
  CORS_ORIGINS: process.env.CORS_ORIGINS,
  PLATFORM_BASE_DOMAIN: process.env.PLATFORM_BASE_DOMAIN ?? 'openlms.local',
  CUSTOM_DOMAINS_ENABLED: process.env.CUSTOM_DOMAINS_ENABLED ?? 'false',
  CUSTOM_DOMAIN_CNAME_TARGET: process.env.CUSTOM_DOMAIN_CNAME_TARGET ?? '',
  VERCEL_EDGE_ROUTING_ENABLED:
    process.env.VERCEL_EDGE_ROUTING_ENABLED ?? 'false',
  AUTH_COOKIE_DOMAIN: process.env.AUTH_COOKIE_DOMAIN,
  SAAS_PLANS_ENABLED: process.env.SAAS_PLANS_ENABLED ?? 'false',
  PLATFORM_PLANS_CONFIG_PATH: process.env.PLATFORM_PLANS_CONFIG_PATH,
  SHOWCASE_DEMO_HOSTS: process.env.SHOWCASE_DEMO_HOSTS ?? 'openlms.billionlogic.com',
  CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
  CLOUDFLARE_ZONE_ID: process.env.CLOUDFLARE_ZONE_ID,
  CLOUDFLARE_VERCEL_CNAME_TARGET:
    process.env.CLOUDFLARE_VERCEL_CNAME_TARGET ?? 'cname.vercel-dns.com',
  VERCEL_AUTH_TOKEN: process.env.VERCEL_AUTH_TOKEN,
  VERCEL_PROJECT_ID: process.env.VERCEL_PROJECT_ID,
  VERCEL_TEAM_ID: process.env.VERCEL_TEAM_ID,
  MONGODB_URI: process.env.MONGODB_URI,
  REDIS_URL: process.env.REDIS_URL,
  STORAGE: process.env.STORAGE_PROVIDER ?? null,
  JWT_SECRET_KEY: process.env.JWT_SECRET_KEY ?? 'default_jwt_secret_key',
  JWT_EXPIRATION_TIME: process.env.JWT_EXPIRATION_TIME ?? '24h',
  LOCAL_UPLOAD_PATH: process.env.LOCAL_UPLOAD_PATH || 'uploads',
  HLS_STREAM_SIGNING_SECRET:
    process.env.HLS_STREAM_SIGNING_SECRET ??
    process.env.JWT_SECRET_KEY ??
    'default_jwt_secret_key',
  HLS_DELIVERY_MODE: process.env.HLS_DELIVERY_MODE ?? 'manifest_rewrite',
  HLS_CDN_BASE_URL: process.env.HLS_CDN_BASE_URL ?? '',
  VIDEO_MAX_UPLOAD_BYTES: Number(
    process.env.VIDEO_MAX_UPLOAD_BYTES || 5 * 1024 * 1024 * 1024,
  ),
  VIDEO_PART_SIZE_BYTES: Number(
    process.env.VIDEO_PART_SIZE_BYTES || 8 * 1024 * 1024,
  ),
  VIDEO_QUEUE_NAME: process.env.VIDEO_QUEUE_NAME ?? 'video-transcoding',
  AWS: {
    AWS_REGION: process.env.AWS_REGION,
    AWS_BUCKET_NAME: process.env.AWS_BUCKET_NAME,
  },
  contact: {
    inboxEmails: (process.env.CONTACT_INBOX_EMAIL ?? '')
      .split(',')
      .map((addr) => addr.trim())
      .filter(Boolean),
  },
});
