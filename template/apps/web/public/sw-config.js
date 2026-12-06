self.NJA_SW_CONFIG = {
  appId: "{{name}}",
  // First 8 hex characters of public/offline.html's sha256: change it whenever that file changes.
  offlineRevision: "f1520c90",
  notificationIcon: "/icons/web-app-manifest-192x192.png",
  // Offline mode (opt-in, see src/features/offline-mode/offlineModeConfig.ts). Once the app
  // configures it, uncomment both keys: the worker then precaches the offline shell
  // (/offline, one entry per extra locale) from /offline-manifest.json, and answers image
  // GETs to the API origins from the images cache. This file is static and cannot read the
  // env: list every API origin (production and local dev) by hand.
  // offlineShell: { default: "/offline", locales: {} },
  // offlineImageHosts: ["https://api.example.com", "http://api.{{name}}.test:4050"],
};
