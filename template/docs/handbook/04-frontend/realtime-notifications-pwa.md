---
title: Realtime, notifications and the PWA
section: 04-frontend
---

Three mechanisms deliver events to a signed-in browser: a socket for live in-app
notifications, Web Push for notifications while the tab is closed, and a service worker
that also makes the app installable and gives it an offline fallback. All three are wired
by the session shell the two authenticated layouts render; none of them runs for a
signed-out visitor.

## The socket

`SocketProvider` is mounted by
`apps/web/src/features/common/components/session/AppShell.tsx` — the shell both
`apps/web/src/app/[locale]/(admin)/layout.tsx` and `apps/web/src/app/[locale]/(main)/layout.tsx`
render — and by `apps/web/src/app/[locale]/(public-help)/help/layout.tsx`. Each passes the
session promise from `ServerSession.read()`, not a token: the layouts never await.

The provider is a thin wrapper. It resolves the token from the session in an effect, so it
never suspends and its children render at once, then calls `useSocket({ token })`
unconditionally. `useSocket` returns early while the token is empty, and the provider
spreads a default context underneath whose `socket` is `null` and whose `sendMessage` is a
no-op — so every consumer works unconditionally, including a signed-out help reader.

`useSocket` connects `socket.io-client` to `ENV.API_URL` with `auth: { token }`,
`transports: ["websocket"]` and a 20-second timeout. It keeps the connection on `window`
under a key derived from the API URL, reuses a live one, and calls `removeAllListeners()`
before re-attaching — React Strict Mode double-mounts would otherwise stack duplicate
handlers on the same socket.

Four events are subscribed:

| Event | Handler |
|---|---|
| `connect` / `disconnect` | Flip `isConnected` |
| `message` | Appended to a `messages` array |
| `notification` | Rehydrated and appended to `socketNotifications` |

The `notification` payload arrives as a JSON:API document `{ data, included }` while
`rehydrate` expects `{ jsonApi, included }`, so the handler maps it, and warns and returns
on an unexpected shape rather than letting a malformed payload throw inside the socket
callback.

Two more events are subscribed elsewhere, by the package's `CurrentUserProvider`:
`company:credits_updated` and `company:subscription_updated`. The first writes a transient
credit override that a real user refresh clears; the second refreshes the subscription
state. The assistant feature subscribes to `assistant:status`.

`useSocketContext()` is the consumer hook and throws outside a provider.

## Notifications

`useNotificationSync` is the bridge between the socket and the notification list:

```ts
const { socketNotifications, clearSocketNotifications } = useSocketContext();
const { addSocketNotifications } = useNotificationContext();
// on change: add, then clear
```

It is called once, from `apps/web/src/features/common/components/details/LayoutDetails.tsx`,
alongside `usePageTracker`. Nothing else should call it — two callers would race to drain
the same array.

`NotificationContextProvider` owns the list. It exposes `notifications`,
`setNotifications`, `addNotification`, `addSocketNotifications`, `loadNotifications`,
`markNotificationsAsRead`, `generateNotification`, `generateToastNotification`,
`isLoading`, `error`, `lastLoaded` and `shouldRefresh` (a five-minute staleness flag). A
ref holds the in-flight `loadNotifications` promise so concurrent callers share one
request.

`LayoutDetails` calls `loadNotifications()` on mount **only for non-administrators** —
administrators have no company and therefore no notification feed.

The list UI is `NotificationsListContainer` (mounted at `/notifications`),
`NotificationsList`, `Notification` (which supplies both the menu-item and the toast
rendering) and `NotificationErrorBoundary`. **There is no component named
`NotificationBell`**: the bell in the sidebar footer is `NotificationModal`, mounted by
`apps/web/src/features/common/components/navigations/UserSidebarFooter.tsx` and hidden
from administrators.

## Web push

`PushNotificationProvider` wraps `usePushNotifications()`, which runs once per user and
does this, in order:

1. **Capability check** — `"serviceWorker" in navigator && "PushManager" in window`.
   Anything else is a silent no-op.
2. **Per-user session dedup** — a `sessionStorage` key `push_registered_<userId>` holds a
   hash of the last registered subscription. The API call is skipped when the hash has not
   changed.
3. **Worker registration.** It registers `/sw.js` (`apps/web/public/sw.js`) with
   `updateViaCache: "none"`, in every environment — the same URL and options the app's
   `PWAProvider` uses, so the two registrations are one.
4. **Permission.** Reads `Notification.permission` and calls `requestPermission()` only
   when it is `"default"`. A denial returns quietly — it is a user decision, not an error.
5. **VAPID key.** `ENV.VAPID_PUBLIC_KEY` (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`), trimmed,
   converted from URL-safe base64 to a `Uint8Array`. An empty key aborts.
6. **Subscribe.** `registration.pushManager.getSubscription()`, then `subscribe({
   userVisibleOnly: true, applicationServerKey })` if there is none.
7. **Register with the API.** `PushService.register({ data: { endpoint, keys } })`, then
   store the hash.

The whole hook is gated on `currentUser && !hasRole(Administrator)` — administrators are
never subscribed.

## The service worker

The worker is three static files in `apps/web/public`, served as they are — no build
step, no rewrite:

| File | What it is |
|---|---|
| `apps/web/public/sw.js` | The library's standard worker (`@carlonicora/nextjs-jsonapi/pwa/sw.js`), copied byte for byte. Never edit it here: change the library, release it, copy it again |
| `apps/web/public/sw-config.js` | The per-app values the worker loads with `importScripts`: `appId`, `offlineRevision`, `notificationIcon`, and the two commented-out offline-mode keys |
| `apps/web/public/offline.html` | The self-contained offline page: inline styles and icons, no build assets, filled by hand from the library's `pwa/offline.template.html` |

`apps/web/src/__tests__/service-worker-files.spec.ts` guards the set: `sw.js` must match
the library's bytes, `offlineRevision` must be the first 8 hex characters of
`offline.html`'s sha256, and the notification icon must exist.

### What the worker does

- **Install** caches `/offline.html` in `<appId>-offline-<offlineRevision>`. A failed fetch
  fails the install, so the previous worker stays in charge. There is no automatic
  `skipWaiting`: the new worker waits until the user accepts the update toast, which
  posts `SKIP_WAITING`.
- **Activate** deletes every other cache, enables navigation preload and claims the open
  clients.
- **Fetch** intercepts **navigations only**. A navigation goes to the network (or its
  preload); when that fails it is answered from the cached `offline.html`, and when that
  is missing too, from an inline fallback page — never a bare network error. Every other
  request goes straight to the network without `respondWith`, so nothing auth-scoped is
  ever written to a cache.
- **Push** carries three handlers: `push` (shows a notification with
  `notificationIcon` and the payload URL as `data`), `notificationclick` (focuses a
  matching window or opens one), and `pushsubscriptionchange` (re-subscribes with the old
  application server key and posts `PUSH_RESUBSCRIBED` to one open client — without it,
  rotated endpoints die silently and the API just collects 410s).

Development and production run the same worker. Because it never caches a build chunk
unless offline mode is on, there is no separate dev worker and no dev teardown.

### Offline mode (opt-in, off by default)

`apps/web/src/features/offline-mode` is the app side of the library's offline layer
(`@carlonicora/nextjs-jsonapi/offline`). It ships inert: `buildOfflineModeConfig()` in
`apps/web/src/features/offline-mode/offlineModeConfig.ts` returns `null`, so
`OfflineModeRuntime` (mounted by `AppShell`) renders nothing and the worker precaches no
shell. The file's header lists what an app must supply to turn it on — the root module and
its sync endpoint, the record types, the custom routes, the screens in
`apps/web/src/features/offline-mode/offlineModeScreens.ts` — and the switch in
`apps/web/public/sw-config.js`: uncommenting `offlineShell` (and `offlineImageHosts` when
records carry API images).

Once `offlineShell` is set, the worker additionally:

- reads `apps/web/src/app/offline-manifest.json/route.ts` at install (`{ buildId, assets }`:
  the build's static files, the SQLite files, the manifest and icons) and precaches every
  asset plus the offline shell page in `<appId>-shell-<buildId>`;
- answers a failed navigation with the shell page of its locale before falling back to
  `offline.html`;
- serves `/_next/static/` cache-first from the shell cache (network first under `next
  dev`), and re-reads the manifest after online navigations so a deploy refreshes the
  shell without a new worker.

`apps/web/scripts/copy-offline-sqlite.mjs` runs before every `dev` and `build` and copies
the library's SQLite files into the gitignored `offline-sqlite` folder of the app's public directory, which the
device worker loads at run time.

## Install, update and offline UI

`apps/web/src/hooks/usePWA.ts` owns the browser-facing PWA state: `isIOS`,
`isStandalone`, `isOnline`, `canInstall`, `showInstallPrompt`, `updateAvailable`, plus
`install()`, `dismissInstallPrompt()` and `applyUpdate()`.

- It does not register the worker; it only watches `navigator.serviceWorker.ready` for a
  waiting update, and only in production.
- `isOnline` starts `true` and changes only on the `online`/`offline` events.
  `navigator.onLine` can report `false` on a working dev connection.
- `applyUpdate()` adds a one-shot `controllerchange` listener **before** posting
  `SKIP_WAITING`, so the reload happens after activation. Reloading immediately can beat
  activation and serve the old assets again, and the update toast comes straight back.
- The install prompt is suppressed once dismissed, via a `localStorage` key.

`apps/web/src/features/pwa/components/PWAProvider.tsx` is mounted by the root layout. It
registers `/sw.js` for every visitor with a **relative** URL (registration is same-origin
only, so an absolute URL silently fails on a preview domain, an IP or localhost), shows
the update and offline/online states as sonner toasts with stable ids, and renders
`InstallPrompt`.

## Manifest, icons and splash images

`apps/web/public/manifest.json` declares `{{name}}` as both name and short name,
`start_url: "/"`, `display: "standalone"`, a white background, a black theme colour, the
`productivity` category, and ten icons — eight `any` plus two `maskable` (192 and 512).
The root layout links it through `metadata.manifest` and adds the Apple touch icon and
five `apple-splash-*` startup images with device-specific media queries.

`apps/web/scripts/generate-icons.py` regenerates the whole set from one source PNG
(`apps/web/public` holds the placeholder). It needs Pillow, detects a primary colour from
the source by ignoring near-white and transparent pixels, produces a white-on-brand
variant for the splash screens, and writes the icons, the favicon and the splash images.
Replacing the brand means replacing the source image and re-running it.

## The offline route

`apps/web/src/app/[locale]/offline/page.tsx` is the offline shell. It renders
`OfflineModeShell`, which builds the session from the browser (no token, no API call) and,
while offline mode is not configured, shows the "You are offline" page. With offline mode
on, the worker caches this page and serves it for a failed navigation, and it draws that
path's screen from the device copy. While offline mode is off, a failed navigation gets
`apps/web/public/offline.html` instead.

It sits directly under `[locale]`, outside every route group, and
`apps/web/src/proxy.ts` lists `/offline` in `PUBLIC_PATHS`. The exemption is not
cosmetic: the proxy's matcher skips any path containing a dot, `/offline` has none, and an
auth-gated `/offline` would make the worker cache a redirect to `/login` — so the shell
would never render for the signed-out or expired session that needs it most.

## Where to look

| File | Why |
|---|---|
| `apps/web/public/sw.js` | The library worker: the offline fallback, offline mode, the push handlers |
| `apps/web/public/sw-config.js` | The per-app worker values, and the offline-mode switch |
| `apps/web/public/offline.html` | The fallback page and how to change it |
| `apps/web/src/__tests__/service-worker-files.spec.ts` | The guards on the three worker files |
| `apps/web/src/features/offline-mode/offlineModeConfig.ts` | What turning offline mode on takes |
| `apps/web/src/hooks/usePWA.ts` | Update detection, online state and the install prompt |
| `apps/web/src/features/pwa/components/PWAProvider.tsx` | Registration, the update and offline toasts, the install prompt |
| `apps/web/public/manifest.json` | The installable-app declaration |
| `apps/web/scripts/generate-icons.py` | Regenerating every icon and splash image |
| `apps/web/src/features/common/components/details/LayoutDetails.tsx` | The single call site of `useNotificationSync` |

## Gaps and drift

- `PWAProvider` and the package's `usePushNotifications` both register the worker. They
  must keep the same URL and options (`/sw.js`, `updateViaCache: "none"`), or the two
  would replace each other's registration on every mount.
- `offlineRevision` in `apps/web/public/sw-config.js` must be updated by hand after any
  edit to `apps/web/public/offline.html`; the guard spec catches a mismatch, nothing
  updates it.
- The socket's default context is published whenever no token is present, so
  `useSocketContext()` never throws in a signed-out tree and a missing socket is
  indistinguishable from a disconnected one.
- I did not examine the package's `NotificationModal`, `NotificationsList` or
  `PushService` internals, the API side of push delivery, or the behaviour of the worker
  under an actual deploy.
