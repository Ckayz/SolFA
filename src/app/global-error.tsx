"use client";

import { useEffect } from "react";

// Root-level error boundary — last line of defense. Replaces Next.js's
// default blank "Application error" page when even the locale layout fails.
// MUST include its own <html> and <body> tags because it replaces the
// root layout entirely.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global-error] Caught render error:", {
      digest: error.digest,
      message: error.message,
      stack: error.stack,
    });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily:
            "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          background: "#f9fafb",
          color: "#111827",
        }}
      >
        <div
          style={{
            maxWidth: 420,
            width: "100%",
            margin: "0 16px",
            padding: 24,
            borderRadius: 16,
            background: "#ffffff",
            border: "1px solid #e5e7eb",
            textAlign: "center",
          }}
        >
          <h2
            style={{
              fontSize: 16,
              fontWeight: 600,
              marginBottom: 4,
              color: "#111827",
            }}
          >
            Something went wrong
          </h2>
          <p style={{ fontSize: 14, color: "#4b5563", margin: "8px 0 16px" }}>
            An unexpected error occurred. Your data is safe.
          </p>
          {error?.digest ? (
            <p
              style={{
                fontSize: 11,
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                color: "#9ca3af",
                marginBottom: 16,
              }}
            >
              ref: {error.digest}
            </p>
          ) : null}
          <div
            style={{
              display: "flex",
              gap: 8,
              flexDirection: "column",
              justifyContent: "center",
            }}
          >
            <button
              type="button"
              onClick={() => reset()}
              style={{
                padding: "8px 12px",
                background: "#2563eb",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined") window.location.assign("/");
              }}
              style={{
                padding: "8px 12px",
                background: "#fff",
                color: "#374151",
                border: "1px solid #d1d5db",
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Go home
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
