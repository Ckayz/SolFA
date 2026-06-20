"use client";

import { motion, useReducedMotion } from "framer-motion";

/**
 * SolFA loading indicator — a spinning soccer ball (fits the FIFA World Cup
 * theme). Theme-aware via currentColor; honors reduced-motion. Same
 * `{ size, className }` API as the old loader so call sites are unchanged.
 */
export function SolfaLoader({
  size = 96,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <output aria-label="Loading" className={`inline-flex ${className}`}>
      <motion.span
        aria-hidden="true"
        className="relative inline-block text-[#111111] dark:text-white"
        style={{ width: size, height: size }}
        animate={reduce ? undefined : { rotate: 360 }}
        transition={{ repeat: Infinity, ease: "linear", duration: 1.8 }}
      >
        <svg
          viewBox="0 0 100 100"
          width={size}
          height={size}
          className="h-full w-full"
        >
          {/* ball */}
          <circle
            cx="50"
            cy="50"
            r="46"
            fill="currentColor"
            fillOpacity="0.06"
            stroke="currentColor"
            strokeWidth="3"
          />
          {/* centre pentagon */}
          <polygon
            points="50,35 64.3,45.4 58.8,62.1 41.2,62.1 35.7,45.4"
            fill="currentColor"
          />
          {/* seams from each pentagon vertex out to the rim */}
          <g
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          >
            <line x1="50" y1="35" x2="50" y2="8" />
            <line x1="64.3" y1="45.4" x2="86" y2="37" />
            <line x1="58.8" y1="62.1" x2="71" y2="86" />
            <line x1="41.2" y1="62.1" x2="29" y2="86" />
            <line x1="35.7" y1="45.4" x2="14" y2="37" />
          </g>
        </svg>
      </motion.span>
    </output>
  );
}
