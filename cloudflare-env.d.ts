declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    TRUST_SITES_IDENTITY?: string;
    BUCKET?: R2Bucket;
    INITIAL_IMPORT_KEY?: string;
    MAIL_PROVIDER?: string;
    GMAIL_GATEWAY_URL?: string;
    GMAIL_GATEWAY_SECRET?: string;
    RESEND_API_KEY?: string;
    MAIL_FROM?: string;
    APP_URL?: string;
    ADMIN_REGISTRATION_KEY?: string;
    ADMIN_LOGIN_EMAIL?: string;
    ADMIN_LOGIN_PASSKEY?: string;
    AUTH_LOCAL_PREVIEW?: string;
    REMINDER_CRON_KEY?: string;
  }
}
