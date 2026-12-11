/**
 * Lightweight native-compositor scroll helpers.
 * Leaves native mouse-wheel, laptop Precision Touchpad, and mobile 120Hz momentum
 * 100% on the browser GPU compositor thread (zero main-thread `wheel` blocking).
 */

const prefersReducedMotion = (): boolean => {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
};

/**
 * Keeps API compatibility for route changes (no-op with native compositor scroll).
 */
export const syncSmoothScroll = (_knownY?: number) => {};

/**
 * Smoothly scrolls window to a target Y position (or immediately when reduced motion / immediate is set).
 */
export const smoothScrollTo = (y: number, options?: { immediate?: boolean }) => {
  if (typeof window === 'undefined') return;
  const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const clamped = Math.min(Math.max(0, y), maxScrollY);
  const useInstant = Boolean(options?.immediate || prefersReducedMotion());

  window.scrollTo({
    top: clamped,
    behavior: useInstant ? ('instant' as ScrollBehavior) : 'smooth',
  });
};

/**
 * Smoothly scrolls an element into view just below the sticky header.
 */
export const smoothScrollIntoView = (element: HTMLElement | null, extraOffset = 16) => {
  if (!element || typeof window === 'undefined') return;
  const header = document.querySelector('header');
  const headerHeight = header ? header.getBoundingClientRect().height : 0;
  const elementTop = element.getBoundingClientRect().top + window.scrollY;
  const destination = Math.max(0, elementTop - headerHeight - extraOffset);
  smoothScrollTo(destination);
};

/**
 * Native browser scrolling requires zero blocking wheel listeners.
 * Returns a no-op cleanup function for App lifecycle compatibility.
 */
export const initSmoothScroll = (): (() => void) => {
  return () => {};
};
