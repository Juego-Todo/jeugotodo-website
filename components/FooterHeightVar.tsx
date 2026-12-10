"use client";

import { useEffect } from "react";

/**
 * Publishes the sticky footer's height as --site-footer-h on <html> (0px when the
 * footer is in normal flow, i.e. below lg) so fixed bottom bars can sit above it.
 */
export function FooterHeightVar({ targetId }: { targetId: string }) {
  useEffect(() => {
    const footer = document.getElementById(targetId);
    if (!footer) return;
    const root = document.documentElement;

    const update = () => {
      const sticky = window.getComputedStyle(footer).position === "sticky";
      root.style.setProperty("--site-footer-h", sticky ? `${Math.round(footer.offsetHeight)}px` : "0px");
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(footer);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("--site-footer-h");
    };
  }, [targetId]);

  return null;
}
