/**
 * Centralized API client for backend communication
 * Provides type-safe methods for all backend endpoints
 */

// Get backend URL from environment with correct default.
const getBackendUrl = (): string => {
  if (typeof window === "undefined") {
    // Server-side calls can use the internal service URL.
    return process.env.BACKEND_URL || "http://localhost:3135/api";
  }
  // Browser calls default to the same-origin Next.js API proxy.
  return process.env.NEXT_PUBLIC_BACKEND_URL || "/api";
};

function buildApiUrl(endpoint: string): string {
  const backendUrl = getBackendUrl().replace(/\/+$/, "");
  const path = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  return `${backendUrl}${path}`;
}

function messageFromPayload(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    const message = record.message;
    const error = record.error;
    const details = record.details;
    if (typeof message === "string" && message.trim()) return message;
    if (Array.isArray(message) && message.length > 0) {
      return message.map(String).join(", ");
    }
    if (typeof error === "string" && error.trim()) return error;
    if (typeof details === "string" && details.trim()) return details;
  }
  if (typeof payload === "string" && payload.trim()) return payload;
  return fallback;
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export class ApiError extends Error {
  status: number;
  payload: unknown;
  // True when this error was produced by the request timing out / being
  // aborted, so callers and UI can distinguish "slow venue" from a real
  // HTTP failure. Timeout errors carry status 0 (no HTTP response).
  isTimeout: boolean;

  constructor(
    status: number,
    payload: unknown,
    fallback: string,
    isTimeout = false,
  ) {
    super(messageFromPayload(payload, fallback));
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
    this.isTimeout = isTimeout;
  }
}

// Default per-request timeout. Non-Hyperliquid venues hop browser -> Next.js
// -> NestJS -> live venue HTTP; a slow venue could otherwise hang the request
// indefinitely. 12s bounds the wait and fails fast with a clear error instead
// of a silent spinner. Override per call via `timeoutMs`.
const DEFAULT_TIMEOUT_MS = 12_000;

// Options accepted by every ApiClient helper. Extends RequestInit with
// `accessToken` so callers can opt into Authorization: Bearer <token> without
// hand-rolling headers. Backend routes guarded by PrivyAuthGuard need this.
// `timeoutMs` overrides the default request timeout for a single call
// (pass 0 or a non-positive value to disable the timeout entirely).
export type ApiOptions = Omit<RequestInit, "headers"> & {
  headers?: HeadersInit;
  accessToken?: string | null;
  timeoutMs?: number;
  // Optional background queries often catch errors and render cached fallback
  // state. Let those callers own logging so one transient timeout is not
  // printed twice by the shared client and the caller.
  suppressErrorLog?: boolean;
};

// Compose a caller-supplied AbortSignal (if any) with our timeout signal so
// either source can abort the request. AbortSignal.any is widely available;
// fall back to the timeout signal alone on older runtimes.
function composeSignals(
  callerSignal: AbortSignal | null | undefined,
  timeoutSignal: AbortSignal,
): AbortSignal {
  if (!callerSignal) return timeoutSignal;
  const anyFn = (
    AbortSignal as unknown as {
      any?: (signals: AbortSignal[]) => AbortSignal;
    }
  ).any;
  if (typeof anyFn === "function") {
    return anyFn([callerSignal, timeoutSignal]);
  }
  return timeoutSignal;
}

/**
 * Base fetch wrapper with error handling
 */
async function apiFetch<T>(endpoint: string, options?: ApiOptions): Promise<T> {
  const url = buildApiUrl(endpoint);

  const {
    accessToken,
    headers: callerHeaders,
    signal: callerSignal,
    timeoutMs,
    suppressErrorLog,
    ...rest
  } = options ?? {};
  const headers = new Headers({ "Content-Type": "application/json" });
  if (accessToken) headers.set("authorization", `Bearer ${accessToken}`);
  // Caller-supplied headers win over defaults but lose to nothing — last write.
  if (callerHeaders) {
    new Headers(callerHeaders).forEach((value, key) => {
      headers.set(key, value);
    });
  }

  // Resolve the effective timeout: explicit override wins, else the default.
  // A non-positive value disables the timeout (signal stays caller-only).
  const effectiveTimeout =
    typeof timeoutMs === "number" ? timeoutMs : DEFAULT_TIMEOUT_MS;
  const timeoutSignal =
    effectiveTimeout > 0 ? AbortSignal.timeout(effectiveTimeout) : null;
  const signal = timeoutSignal
    ? composeSignals(callerSignal, timeoutSignal)
    : (callerSignal ?? undefined);

  try {
    const response = await fetch(url, { ...rest, headers, signal });

    const payload = await parseBody(response);

    if (!response.ok) {
      throw new ApiError(
        response.status,
        payload,
        response.statusText || "API request failed",
      );
    }

    return payload as T;
  } catch (error) {
    // AbortSignal.timeout fires a "TimeoutError" DOMException; a manual abort
    // fires an "AbortError". Surface the timeout as a clear ApiError so the UI
    // can show a "request timed out" message instead of a generic failure.
    if (
      timeoutSignal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    ) {
      const message = `Request timed out after ${effectiveTimeout}ms: ${endpoint}`;
      if (!suppressErrorLog) {
        console.error(message, error);
      }
      throw new ApiError(0, { message }, message, true);
    }
    if (!suppressErrorLog) {
      console.error(`API request failed: ${endpoint}`, error);
    }
    throw error;
  }
}

/**
 * GET request helper
 */
function get<T>(endpoint: string, options?: ApiOptions): Promise<T> {
  return apiFetch<T>(endpoint, { ...options, method: "GET" });
}

/**
 * POST request helper
 */
function post<T>(
  endpoint: string,
  data?: unknown,
  options?: ApiOptions,
): Promise<T> {
  return apiFetch<T>(endpoint, {
    ...options,
    method: "POST",
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
}

/**
 * PUT request helper
 */
function put<T>(
  endpoint: string,
  data?: unknown,
  options?: ApiOptions,
): Promise<T> {
  return apiFetch<T>(endpoint, {
    ...options,
    method: "PUT",
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
}

/**
 * DELETE request helper
 */
function del<T>(
  endpoint: string,
  data?: unknown,
  options?: ApiOptions,
): Promise<T> {
  return apiFetch<T>(endpoint, {
    ...options,
    method: "DELETE",
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
}

/**
 * PATCH request helper
 */
function patch<T>(
  endpoint: string,
  data?: unknown,
  options?: ApiOptions,
): Promise<T> {
  return apiFetch<T>(endpoint, {
    ...options,
    method: "PATCH",
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
}

/**
 * Build query string from params object
 */
function buildQueryString(params: object): string {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      searchParams.append(key, String(value));
    }
  });
  const qs = searchParams.toString();
  return qs ? `?${qs}` : "";
}

// Export the API client
export const api = {
  get,
  post,
  put,
  delete: del,
  patch,
  buildQueryString,
  getBackendUrl,
};
