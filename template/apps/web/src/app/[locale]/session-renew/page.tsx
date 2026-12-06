// Renders nothing. It exists only so the browser can fetch it in the background and
// the proxy renews the token cookie on the way (configureAuth renewPath).
export default function SessionRenewPage() {
  return null;
}
