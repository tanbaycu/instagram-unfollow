import { createInstagramDomAdapter } from '../core/dom-adapter.js';
import { createSettingsStore } from '../core/storage.js';
import { createInstagramUnfollowEngine } from '../core/unfollow-engine.js';
import { mountControlPanel } from '../ui/panel.js';

/**
 * Entrypoint Content Script chạy trên *://*.instagram.com/*.
 * Bảo vệ idempotency tránh gắn trùng giao diện khi reload tiện ích.
 */
function bootstrapContentScript() {
  if (window.__INSTAGRAM_SAFE_UNFOLLOW_BOOTSTRAPPED__) {
    return;
  }
  window.__INSTAGRAM_SAFE_UNFOLLOW_BOOTSTRAPPED__ = true;

  const settingsStore = createSettingsStore();
  const dom = createInstagramDomAdapter(document, window);

  let panel = null;

  const engine = createInstagramUnfollowEngine({
    dom,
    settingsStore,
    onStateChange: (snapshot) => {
      panel?.render(snapshot);
    }
  });

  panel = mountControlPanel({
    engine,
    settingsStore,
    doc: document,
    win: window
  });

  engine.init().then((snapshot) => {
    panel.render(snapshot);
  });

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || typeof message.type !== 'string') {
        return false;
      }

      switch (message.type) {
        case 'IG_UNFOLLOW_GET_STATE': {
          sendResponse({ ok: true, snapshot: engine.getSnapshot() });
          return false;
        }
        case 'IG_UNFOLLOW_START': {
          panel.show();
          engine.startFullFlow({ forceRescan: Boolean(message.forceRescan) });
          sendResponse({ ok: true, snapshot: engine.getSnapshot() });
          return false;
        }
        case 'IG_UNFOLLOW_PAUSE': {
          engine.pause();
          sendResponse({ ok: true, snapshot: engine.getSnapshot() });
          return false;
        }
        case 'IG_UNFOLLOW_STOP': {
          engine.stop();
          sendResponse({ ok: true, snapshot: engine.getSnapshot() });
          return false;
        }
        case 'IG_UNFOLLOW_SHOW_PANEL': {
          panel.show();
          sendResponse({ ok: true, snapshot: engine.getSnapshot() });
          return false;
        }
        default:
          return false;
      }
    });
  }
}

bootstrapContentScript();
