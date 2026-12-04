import { buildApiUrl } from "@/lib/emailSender";

export type AppStateKey =
  | "templates"
  | "campaigns"
  | "recipients"
  | "users"
  | "telemetry";

export interface RemoteAppStateResponse {
  ok: boolean;
  state: Partial<Record<AppStateKey, unknown[] | null>>;
  updatedAt?: Partial<Record<AppStateKey, string>>;
}

/**
 * Fetch persisted application state collections from Cloudflare D1 via Worker API.
 */
export async function fetchRemoteAppState(
  keys?: AppStateKey[],
  timeoutMs = 5000
): Promise<RemoteAppStateResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const qs = keys && keys.length > 0 ? `?keys=${keys.join(",")}` : "";
    const res = await fetch(buildApiUrl(`/api/state${qs}`), {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RemoteAppStateResponse;
    if (!data?.ok || !data.state) return null;
    return data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Save one or more application state collections to Cloudflare D1 via Worker API.
 */
export async function saveRemoteAppState(
  updates: Partial<Record<AppStateKey, unknown[]>>
): Promise<boolean> {
  try {
    const res = await fetch(buildApiUrl("/api/state"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates }),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}
