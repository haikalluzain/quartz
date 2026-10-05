/**
 * Global scrollbar auto-hide manager with smooth fade-out animation.
 * Listens for scroll events in capture phase across all scrollable containers in the application,
 * keeps scrollbars visible during scrolling, holds visibility for an idle duration after scrolling ends,
 * and smoothly animates the thumb opacity down to 0 over a prolonged fade-out period.
 */

const DEFAULT_HOLD_TIMEOUT_MS = 1000;
const DEFAULT_FADE_DURATION_MS = 700;
const MAX_OPACITY = 0.18;

interface ElementScrollState {
  target: HTMLElement;
  holdTimer: number | null;
  animFrame: number | null;
}

export function initAutoHideScrollbar(
  holdTimeoutMs = DEFAULT_HOLD_TIMEOUT_MS,
  fadeDurationMs = DEFAULT_FADE_DURATION_MS
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const scrollStates = new WeakMap<Element, ElementScrollState>();
  const activeStates = new Set<ElementScrollState>();

  const cancelAnimation = (state: ElementScrollState) => {
    if (state.holdTimer !== null) {
      if (typeof window !== 'undefined') {
        window.clearTimeout(state.holdTimer);
      }
      state.holdTimer = null;
    }
    if (state.animFrame !== null) {
      if (typeof window !== 'undefined') {
        if (typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(state.animFrame);
        } else {
          window.clearTimeout(state.animFrame);
        }
      }
      state.animFrame = null;
    }
    activeStates.delete(state);
  };

  const startFadeOut = (state: ElementScrollState) => {
    const target = state.target;
    const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const step = (currentTime: number) => {
      if (typeof window === 'undefined') return;

      const elapsed = currentTime - startTime;
      const progress = Math.min(1, Math.max(0, elapsed / fadeDurationMs));

      // Ease-out cubic curve for soft, gradual decay
      const easeOut = 1 - Math.pow(1 - progress, 3);
      const currentAlpha = MAX_OPACITY * (1 - easeOut);

      if (progress < 1) {
        target.style.setProperty('--sb-thumb', `rgba(250, 249, 245, ${currentAlpha.toFixed(3)})`);
        if (typeof window.requestAnimationFrame === 'function') {
          state.animFrame = window.requestAnimationFrame(step);
        } else {
          state.animFrame = window.setTimeout(() => step(Date.now()), 16);
        }
      } else {
        // Fade completed
        target.style.removeProperty('--sb-thumb');
        target.classList.remove('is-scrolling');
        state.animFrame = null;
        activeStates.delete(state);
      }
    };

    if (typeof window !== 'undefined') {
      if (typeof window.requestAnimationFrame === 'function') {
        state.animFrame = window.requestAnimationFrame(step);
      } else {
        state.animFrame = window.setTimeout(() => step(Date.now()), 16);
      }
    }
  };

  const handleScroll = (e: Event) => {
    const rawTarget = e.target;
    if (!rawTarget) return;

    const target =
      rawTarget instanceof HTMLElement
        ? rawTarget
        : document.documentElement;

    let state = scrollStates.get(target);
    if (!state) {
      state = { target, holdTimer: null, animFrame: null };
      scrollStates.set(target, state);
    }

    // Cancel any pending fade-out or active animation
    cancelAnimation(state);
    activeStates.add(state);

    // Ensure scrolling class and active thumb color are active
    if (!target.classList.contains('is-scrolling')) {
      target.classList.add('is-scrolling');
    }
    target.style.setProperty('--sb-thumb', `rgba(250, 249, 245, ${MAX_OPACITY})`);

    // Schedule fade-out after user stays idle for holdTimeoutMs
    state.holdTimer = window.setTimeout(() => {
      state!.holdTimer = null;
      startFadeOut(state!);
    }, holdTimeoutMs);
  };

  window.addEventListener('scroll', handleScroll, { capture: true, passive: true });

  return () => {
    window.removeEventListener('scroll', handleScroll, { capture: true });
    for (const state of activeStates) {
      cancelAnimation(state);
      state.target.style.removeProperty('--sb-thumb');
      state.target.classList.remove('is-scrolling');
    }
    activeStates.clear();
  };
}
