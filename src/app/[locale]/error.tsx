"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { useEffect } from "react";

// Locale-level error boundary — catches anything that escapes a deeper
// boundary (e.g. /trade/[id]/error.tsx). Keeps users out of the blank
// Next.js "Application error" white screen.
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app/[locale]/error.tsx] Caught render error:", {
      digest: error.digest,
      message: error.message,
      stack: error.stack,
    });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm dark:border-[#353535] dark:bg-[#1A1A1A]">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h2 className="mb-1 text-base font-semibold text-gray-900 dark:text-gray-50">
          Something went wrong
        </h2>
        <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
          An unexpected error occurred. Your data is safe.
        </p>
        {error?.digest ? (
          <p className="mb-4 font-mono text-[11px] text-gray-400 dark:text-gray-500">
            ref: {error.digest}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Try again
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined") window.location.assign("/");
            }}
            className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 dark:border-[#353535] dark:text-gray-200 dark:hover:bg-[#222]"
          >
            Go home
          </button>
        </div>
      </div>
    </div>
  );
}
