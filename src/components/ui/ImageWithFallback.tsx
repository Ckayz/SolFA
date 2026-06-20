"use client";

import Image from "next/image";
import { useState } from "react";

interface ImageWithFallbackProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackText?: string;
}

export function ImageWithFallback({
  src,
  alt,
  className = "",
  fallbackText,
}: ImageWithFallbackProps) {
  const [error, setError] = useState(false);

  // Get first letter for fallback
  const initial = (fallbackText || alt || "?").charAt(0).toUpperCase();

  if (!src || error) {
    return (
      <div
        className={`flex items-center justify-center bg-gray-200 dark:bg-[#111214] text-gray-600 dark:text-[#cfdbe6] font-semibold ${className}`}
      >
        {initial}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <Image
        src={src}
        alt={alt}
        fill
        sizes="100vw"
        className="object-cover"
        unoptimized
        onError={() => setError(true)}
      />
    </div>
  );
}
