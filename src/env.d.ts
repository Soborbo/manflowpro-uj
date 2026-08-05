// Secrets are set with `wrangler secret put <NAME>` and therefore never appear
// in wrangler.jsonc, so `wrangler types` cannot generate them into Env.
// Declared here instead — merges into the generated Cloudflare.Env
// (worker-configuration.d.ts). Optional: every one of them is a soft
// dependency the form pipeline degrades around when unset.
declare namespace Cloudflare {
  interface Env {
    CRM_WEBHOOK_SECRET?: string;
    RESEND_API_KEY?: string;
    BREVO_API_KEY?: string;
    TURNSTILE_SECRET_KEY?: string;
    GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
    GOOGLE_PRIVATE_KEY?: string;
    GOOGLE_SHEET_ID?: string;
  }
}
