/**
 * Connection state for the whole app.
 *
 * Deliberately JS-only: `@react-native-community/netinfo` and `expo-network`
 * are native modules, and adding one means rebuilding the dev client. The
 * signal used here — a failed fetch plus a cheap `/health/live` probe — is the
 * thing the UI actually cares about ("can I reach EchoStream?"), and it also
 * catches the WiFi-with-no-internet case that `isConnected` misses.
 */

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL?.replace(/\/$/, "");

export type NetworkStatus = "unknown" | "online" | "offline";

type Listener = (status: NetworkStatus) => void;

let status: NetworkStatus = "unknown";
let changedAt = 0;
const listeners = new Set<Listener>();

let probeTimer: ReturnType<typeof setInterval> | null = null;
let probeInFlight = false;

function setStatus(next: NetworkStatus) {
  if (status === next) return;
  status = next;
  changedAt = Date.now();
  listeners.forEach((listener) => listener(next));
}

export function getNetworkStatus(): NetworkStatus {
  return status;
}

export function subscribeNetwork(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Any successful API call is proof of a working connection. */
export function markRequestSucceeded() {
  stopProbing();
  setStatus("online");
}

/** A fetch that failed before reaching the server. */
export function markRequestFailed() {
  if (status !== "offline") setStatus("offline");
  startProbing();
}

/**
 * True only once a probe has actually failed, and not in the first moments
 * after that verdict — otherwise a request that races the probe would be
 * rejected while the connection is fine.
 */
export function isOfflineConfirmed(): boolean {
  return status === "offline" && Date.now() - changedAt > 1500;
}

async function probe() {
  if (!BACKEND_URL || probeInFlight) return;
  probeInFlight = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${BACKEND_URL}/health/live`, {
      method: "GET",
      signal: controller.signal,
    });
    if (response.ok) markRequestSucceeded();
  } catch {
    // Still offline; the interval keeps trying.
  } finally {
    clearTimeout(timer);
    probeInFlight = false;
  }
}

function startProbing() {
  if (probeTimer) return;
  probeTimer = setInterval(() => {
    void probe();
  }, 3000);
}

function stopProbing() {
  if (probeTimer) {
    clearInterval(probeTimer);
    probeTimer = null;
  }
}
