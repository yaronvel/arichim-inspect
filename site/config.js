window.ARICHIM_CONFIG = {
  apiBase:
    location.hostname === "localhost" || location.hostname === "127.0.0.1"
      ? "http://127.0.0.1:8787"
      : location.hostname === "arichim-inspect.com" || location.hostname === "www.arichim-inspect.com"
        ? ""
        : "https://arichim-inspect-api.riskdao.workers.dev",
};
