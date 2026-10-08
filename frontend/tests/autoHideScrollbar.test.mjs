import { describe, it } from 'node:test';
import assert from 'node:assert';
import { initAutoHideScrollbar } from '../src/utils/autoHideScrollbar.ts';

describe('Global Auto-Hide Scrollbar Manager with Prolonged Fade-Out', () => {
  it('adds is-scrolling, holds visibility, smoothly fades out, and cleans up', async () => {
    const listeners = {};
    const mockWindow = {
      addEventListener: (type, fn) => {
        listeners[type] = fn;
      },
      removeEventListener: (type) => {
        delete listeners[type];
      },
      setTimeout: (fn, delay) => globalThis.setTimeout(fn, delay),
      clearTimeout: (id) => globalThis.clearTimeout(id),
      requestAnimationFrame: (fn) => globalThis.setTimeout(() => fn(Date.now()), 16),
      cancelAnimationFrame: (id) => globalThis.clearTimeout(id),
    };

    class MockHTMLElement {
      constructor() {
        this.classes = new Set();
        this.classList = {
          add: (c) => this.classes.add(c),
          remove: (c) => this.classes.delete(c),
          contains: (c) => this.classes.has(c),
        };
        this.properties = new Map();
        this.style = {
          setProperty: (k, v) => this.properties.set(k, v),
          removeProperty: (k) => this.properties.delete(k),
          getPropertyValue: (k) => this.properties.get(k) || '',
        };
      }
    }

    const origWindow = globalThis.window;
    const origHTMLElement = globalThis.HTMLElement;
    try {
      globalThis.window = mockWindow;
      globalThis.HTMLElement = MockHTMLElement;

      // 60ms hold + 60ms fade
      const cleanup = initAutoHideScrollbar(60, 60);

      const el = new MockHTMLElement();
      assert.strictEqual(el.classList.contains('is-scrolling'), false, 'Initial state has no is-scrolling');

      // 1. Trigger scroll
      listeners.scroll({ target: el });
      assert.strictEqual(el.classList.contains('is-scrolling'), true, 'Should add is-scrolling on scroll');
      assert.strictEqual(el.style.getPropertyValue('--sb-thumb'), 'rgba(250, 249, 245, 0.18)', 'Should set full alpha');

      // 2. Before hold timeout (30ms): should still be held at full alpha
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.strictEqual(el.classList.contains('is-scrolling'), true);

      // 3. Trigger another scroll: resets hold timer for another 60ms
      listeners.scroll({ target: el });
      await new Promise((resolve) => setTimeout(resolve, 30));
      assert.strictEqual(el.classList.contains('is-scrolling'), true, 'Should stay held after reset');

      // 4. Wait past hold timeout into fade phase (+45ms -> 75ms total from reset): fade is active
      await new Promise((resolve) => setTimeout(resolve, 45));
      assert.strictEqual(el.classList.contains('is-scrolling'), true, 'Still scrolling class during fade');

      // 5. Wait for fade to finish (another 70ms -> 145ms total from reset): should clean up
      await new Promise((resolve) => setTimeout(resolve, 70));
      assert.strictEqual(el.classList.contains('is-scrolling'), false, 'is-scrolling removed after fade finishes');
      assert.strictEqual(el.style.getPropertyValue('--sb-thumb'), '', '--sb-thumb removed after fade finishes');

      // 6. Test interrupt: scroll during fade should reset back to full alpha
      listeners.scroll({ target: el });
      assert.strictEqual(el.style.getPropertyValue('--sb-thumb'), 'rgba(250, 249, 245, 0.18)');
      await new Promise((resolve) => setTimeout(resolve, 70)); // enter fade
      listeners.scroll({ target: el }); // interrupt fade!
      assert.strictEqual(el.style.getPropertyValue('--sb-thumb'), 'rgba(250, 249, 245, 0.18)', 'Restored to full alpha on interrupt');

      cleanup();
      assert.strictEqual(listeners.scroll, undefined, 'Cleanup removes listener');
    } finally {
      globalThis.window = origWindow;
      globalThis.HTMLElement = origHTMLElement;
    }
  });
});
