import "@carlonicora/nextjs-jsonapi/contexts/styles.css";

import { OfflineModeShell } from "@/features/offline-mode/components/OfflineModeShell";

// The offline shell (offline mode, src/features/offline-mode). Once public/sw-config.js
// sets `offlineShell`, the service worker caches this page and serves it for a failed
// navigation to any app URL; it renders that URL's screen from the device copy. Until
// then it only shows the "You are offline" page, and public/offline.html is the fallback.
// Static and client-only: no session read, no await, no API call at build time.
export default function OfflinePage() {
  return <OfflineModeShell />;
}
