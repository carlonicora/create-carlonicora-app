"use client";

import { buildOfflineModeConfig, setOfflineModeUserId } from "@/features/offline-mode/offlineModeConfig";
import { useCurrentUserContext } from "@carlonicora/nextjs-jsonapi/contexts";
import {
  configureOffline,
  isOfflineConfigured,
  onUserSignedIn,
  refreshOfflineDeviceState,
  startOfflineRuntime,
  useOfflineState,
} from "@carlonicora/nextjs-jsonapi/offline";
import { useEffect, useState } from "react";

// Rendered once inside the app shell (it needs the current user) and in the offline
// shell. Configures the offline layer, reads this device's offline-mode switch, and
// clears other users' device databases that hold nothing unsent. The sync/drain runtime
// runs only while offline mode is on for this device. Renders nothing, and does nothing
// while buildOfflineModeConfig() answers null.
export function OfflineModeRuntime() {
  const { currentUser } = useCurrentUserContext();
  const { enabled } = useOfflineState();
  const userId = currentUser?.id;
  // The user whose sign-in clean-up finished: the runtime starts only after it.
  const [signedInUserId, setSignedInUserId] = useState<string | undefined>(undefined);

  useEffect(() => {
    setOfflineModeUserId(userId);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    if (!isOfflineConfigured()) {
      const config = buildOfflineModeConfig();
      if (!config) return;
      configureOffline(config);
    }
    refreshOfflineDeviceState();

    let cancelled = false;
    onUserSignedIn(userId)
      .catch((error) => console.error("[offline] could not clear other users' device data", error))
      .finally(() => {
        if (!cancelled) setSignedInUserId(userId);
      });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || !enabled || signedInUserId !== userId) return;
    const stop = startOfflineRuntime();
    return () => stop();
  }, [userId, enabled, signedInUserId]);

  return null;
}
