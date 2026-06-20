// Auth-aware POST helper for Kalshi backend calls (/kalshi/order,
// /kalshi/send-transaction, /kalshi/order-tracking). Mirrors the predictefy
// pattern of raw `fetch` + safe JSON parsing so callers can read the response
// body whether the request succeeds or fails — the centralized ApiClient throws
// on !ok and swallows the upstream error shape. Lives in its own file (no heavy
// imports) so it stays self-contained and directly testable.

async function parseBody(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : { value: parsed };
  } catch {
    return { raw: text };
  }
}

export async function postWithAuth(
  path: string,
  body: unknown,
  accessToken: string | null,
): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  const res = await fetch(`/api${path.startsWith("/") ? path : `/${path}`}`, {
    method: "POST",
    headers,
    cache: "no-store",
    body: JSON.stringify(body),
  });
  return {
    ok: res.ok,
    status: res.status,
    json: await parseBody(res),
  };
}

// GET counterpart used by the order-status polling loop. The endpoint is
// unguarded server-side so no Authorization header is attached. Returning the
// parsed body on non-ok responses lets the polling loop break out with a real
// error instead of looping silently until timeout.
export async function getJsonSafe(
  path: string,
): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const res = await fetch(`/api${path.startsWith("/") ? path : `/${path}`}`, {
    method: "GET",
    cache: "no-store",
  });
  return {
    ok: res.ok,
    status: res.status,
    json: await parseBody(res),
  };
}
