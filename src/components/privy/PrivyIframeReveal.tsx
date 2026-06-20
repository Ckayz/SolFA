"use client";

import * as React from "react";

const REVEAL_ATTR = "data-privy-revealed";

/**
 * Privy mounts cross-origin iframes (export wallet, etc.). Their HTML often paints a white body
 * before client styles apply — we cannot style inside the iframe. Keeping the iframe at opacity 0
 * until `load` + a short delay lets the embed paint before we fade it in.
 */
export default function PrivyIframeReveal() {
  React.useEffect(() => {
    const processed = new WeakSet<HTMLIFrameElement>();

    function scheduleReveal(iframe: HTMLIFrameElement) {
      const mark = () => {
        if (iframe.getAttribute(REVEAL_ATTR) === "1") return;
        iframe.setAttribute(REVEAL_ATTR, "1");
      };

      const afterPaint = () => {
        const delayMs = document.documentElement.classList.contains("dark")
          ? 420
          : 220;
        window.setTimeout(() => {
          requestAnimationFrame(() => {
            requestAnimationFrame(mark);
          });
        }, delayMs);
      };

      iframe.addEventListener("load", afterPaint, { once: true });

      window.setTimeout(() => {
        if (iframe.getAttribute(REVEAL_ATTR) !== "1") mark();
      }, 4000);
    }

    function scan() {
      document
        .querySelectorAll<HTMLIFrameElement>('iframe[src*="privy.io"]')
        .forEach((iframe) => {
          if (processed.has(iframe)) return;
          processed.add(iframe);
          scheduleReveal(iframe);
        });
    }

    scan();
    const observer = new MutationObserver(scan);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
      childList: true,
      subtree: true,
    });
    window.addEventListener("resize", scan);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", scan);
    };
  }, []);

  return null;
}
