import { useEffect, useLayoutEffect } from "react";
import { useLocation } from "wouter";

const instant = "instant" as ScrollBehavior;

// How much of the sticky header will cover the page once we land at targetTop.
// On phones and tablets the header's top row slides away while scrolling down,
// leaving only the tab row, so less space is needed there.
function headerSpace(targetTop: number) {
  const header = document.querySelector<HTMLElement>("header[data-site-header]");
  if (!header) return 0;
  const full = header.offsetHeight;
  const hide = Number(header.dataset.hideOffset || 0);
  const topRowHidden = header.dataset.topHidden === "true";
  const landingY = targetTop - full;
  const goingDown = landingY > window.scrollY + 10;
  const rowWillHide = hide > 0 && landingY > 80 && (goingDown || topRowHidden);
  return (rowWillHide ? full - hide : full) + 16;
}

export function scrollToSection(id: string, behavior: ScrollBehavior = "smooth") {
  const el = document.getElementById(id);
  if (!el) return false;
  // Land on the section's content, not the empty padding above it.
  const padding = parseFloat(getComputedStyle(el).paddingTop) || 0;
  const top = el.getBoundingClientRect().top + window.scrollY + padding;
  window.scrollTo({ top: Math.max(0, top - headerSpace(top)), left: 0, behavior });
  return true;
}

export default function ScrollManager() {
  const [location] = useLocation();

  // Let us decide where each page opens, instead of the browser reusing the old position.
  useEffect(() => {
    if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
  }, []);

  // New page: open at the top, or at the linked section (e.g. /umrah#packages).
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: instant });
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;

    // Images and package data can still be loading, which moves sections,
    // so re-check the position a few times until the user scrolls themselves.
    let stopped = false;
    const stop = () => { stopped = true; };
    const opts = { passive: true } as const;
    window.addEventListener("wheel", stop, opts);
    window.addEventListener("touchstart", stop, opts);
    window.addEventListener("keydown", stop);
    const timers = [0, 120, 300, 600, 1000, 1600].map((ms) =>
      window.setTimeout(() => { if (!stopped) scrollToSection(id, instant); }, ms),
    );
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [location]);

  // Section links on the same page (e.g. "View Packages"): glide to exactly where it starts.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href*='#']") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || !a.hash || a.hash === "#") return;
      if (a.origin !== window.location.origin || a.pathname !== window.location.pathname) return;
      const id = decodeURIComponent(a.hash.slice(1));
      if (!document.getElementById(id)) return;
      e.preventDefault();
      window.history.replaceState(window.history.state, "", a.hash);
      scrollToSection(id);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
