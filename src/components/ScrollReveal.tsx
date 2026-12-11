import { useEffect } from 'react';

const REVEAL_SELECTOR =
  '.reveal-on-scroll, .reveal-word, .reveal-image, .reveal-from-left, .reveal-from-right';
const UNREVEALED_SELECTOR =
  '.reveal-on-scroll:not(.is-revealed), .reveal-word:not(.is-revealed), .reveal-image:not(.is-revealed), .reveal-from-left:not(.is-revealed), .reveal-from-right:not(.is-revealed)';

/**
 * Global Scroll Reveal Initializer Hook
 * Watches DOM mutations (so async <Suspense> lazy routes and tab switches are ALWAYS
 * picked up cleanly on first load without needing a page refresh) and reveals
 * elements immediately via IntersectionObserver + viewport check.
 */
export const useGlobalScrollReveal = (triggerKey?: unknown) => {
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const isMobile =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(max-width: 768px)').matches;

    const revealAllImmediately = () => {
      document.querySelectorAll(REVEAL_SELECTOR).forEach((el) => el.classList.add('is-revealed'));
    };

    // On mobile devices and reduced-motion, reveal all immediately with zero CPU/layout overhead
    if (prefersReduced || isMobile || !('IntersectionObserver' in window)) {
      revealAllImmediately();
      if (typeof MutationObserver === 'undefined') return;
      const mo = new MutationObserver(revealAllImmediately);
      mo.observe(document.body, { childList: true, subtree: true });
      return () => mo.disconnect();
    }

    const observedSet = new WeakSet<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.01,
        rootMargin: '80px 0px 140px 0px',
      }
    );

    const observeAll = () => {
      const targets = document.querySelectorAll(UNREVEALED_SELECTOR);
      const vh = window.innerHeight || 900;
      for (let i = 0; i < targets.length; i++) {
        const target = targets[i];
        const rect = target.getBoundingClientRect();
        // Instantly reveal anything already within or above the current viewport
        if (rect.top < vh + 120 && rect.bottom >= -120) {
          target.classList.add('is-revealed');
          continue;
        }
        if (!observedSet.has(target)) {
          observedSet.add(target);
          observer.observe(target);
        }
      }
    };

    // Initial scan + MutationObserver for async <Suspense> chunks and dynamic state views
    observeAll();
    const rafId = requestAnimationFrame(observeAll);
    const timer = setTimeout(observeAll, 150);

    let mutationObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        observeAll();
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
      observer.disconnect();
      mutationObserver?.disconnect();
    };
  }, [triggerKey]);
};
