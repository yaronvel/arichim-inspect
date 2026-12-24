window.ARICHIM_CONFIG = {
  // After deploying the Cloudflare Worker, paste its URL here.
  // Local development uses the Wrangler dev server automatically.
  apiBase:
    location.hostname === "localhost" || location.hostname === "127.0.0.1"
      ? "http://127.0.0.1:8787"
      : "https://arichim-inspect-api.YOUR_SUBDOMAIN.workers.dev",
};
