import {
  DEFAULT_SETTINGS,
  RUNTIME_LIMITS,
  SPEED_PRESETS,
  STORAGE_KEYS
} from '../constants/config.js';
import { normalizeUsername } from './classifier.js';

/**
 * Chuẩn hóa cấu hình đầu vào tránh NaN hoặc tốc độ thấp hơn ngưỡng an toàn của Instagram.
 */
export function sanitizeSettings(raw = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...(raw || {}) };
  const presetKey = Object.prototype.hasOwnProperty.call(SPEED_PRESETS, merged.preset)
    ? merged.preset
    : 'BALANCED';

  let minDelayMs = Math.max(
    RUNTIME_LIMITS.MIN_ALLOWED_DELAY_MS,
    Math.round(Number(merged.minDelayMs) || DEFAULT_SETTINGS.minDelayMs)
  );
  let maxDelayMs = Math.max(
    minDelayMs,
    Math.round(Number(merged.maxDelayMs) || DEFAULT_SETTINGS.maxDelayMs)
  );
  let batchSize = Math.max(0, Math.floor(Number(merged.batchSize) || 0));
  let batchCooldownMs = Math.max(0, Math.round(Number(merged.batchCooldownMs) || 0));
  let maxUnfollowsPerSession = Math.max(0, Math.floor(Number(merged.maxUnfollowsPerSession) || 0));

  if (presetKey !== 'CUSTOM') {
    const preset = SPEED_PRESETS[presetKey];
    minDelayMs = preset.minDelayMs;
    maxDelayMs = preset.maxDelayMs;
    batchSize = preset.batchSize;
    batchCooldownMs = preset.batchCooldownMs;
    maxUnfollowsPerSession = preset.maxUnfollowsPerSession;
  }

  return {
    preset: presetKey,
    minDelayMs,
    maxDelayMs,
    batchSize,
    batchCooldownMs,
    maxUnfollowsPerSession,
    skipMutuals: merged.skipMutuals !== false,
    includeRequested: Boolean(merged.includeRequested),
    whitelistRaw: typeof merged.whitelistRaw === 'string' ? merged.whitelistRaw : ''
  };
}

/**
 * Lớp lưu trữ đa môi trường (chrome.storage.local trên trình duyệt, Map trong unit test Node.js).
 * Ngoài settings và UI state, còn lưu bền vững danh sách Người theo dõi (Followers Snapshot)
 * đã quét ở Pha 1 để người dùng có thể chạy nhiều đợt bỏ theo dõi mà không cần quét lại từ đầu.
 */
export function createSettingsStore(chromeStorageArea = null) {
  const storageArea = chromeStorageArea || getChromeLocalStorage();
  const memory = new Map();

  async function readKey(key, fallback) {
    if (storageArea) {
      try {
        const result = await storageArea.get(key);
        return result?.[key] ?? fallback;
      } catch (err) {
        console.warn('[Instagram Safe Unfollow] Không thể đọc chrome.storage.local:', err);
      }
    }
    return memory.has(key) ? memory.get(key) : fallback;
  }

  async function writeKey(key, value) {
    memory.set(key, value);
    if (storageArea) {
      try {
        await storageArea.set({ [key]: value });
      } catch (err) {
        console.warn('[Instagram Safe Unfollow] Không thể ghi chrome.storage.local:', err);
      }
    }
  }

  return {
    async getSettings() {
      const saved = await readKey(STORAGE_KEYS.SETTINGS, null);
      return sanitizeSettings(saved);
    },

    async saveSettings(partial) {
      const current = await this.getSettings();
      const next = sanitizeSettings({ ...current, ...partial });
      await writeKey(STORAGE_KEYS.SETTINGS, next);
      return next;
    },

    async getFollowersSnapshot() {
      const saved = await readKey(STORAGE_KEYS.FOLLOWERS_SNAPSHOT, null);
      if (!saved || !Array.isArray(saved.usernames)) {
        return {
          ownerUsername: '',
          usernames: [],
          expectedTotal: 0,
          updatedAt: 0
        };
      }
      return {
        ownerUsername: normalizeUsername(saved.ownerUsername),
        usernames: saved.usernames.map(normalizeUsername).filter(Boolean),
        expectedTotal: Math.max(0, Number(saved.expectedTotal) || 0),
        updatedAt: Math.max(0, Number(saved.updatedAt) || 0)
      };
    },

    async saveFollowersSnapshot({ ownerUsername = '', usernames = [], expectedTotal = 0 } = {}) {
      const unique = Array.from(new Set(usernames.map(normalizeUsername).filter(Boolean)));
      const next = {
        ownerUsername: normalizeUsername(ownerUsername),
        usernames: unique,
        expectedTotal: Math.max(0, Number(expectedTotal) || 0),
        updatedAt: Date.now()
      };
      await writeKey(STORAGE_KEYS.FOLLOWERS_SNAPSHOT, next);
      return next;
    },

    async clearFollowersSnapshot() {
      const empty = {
        ownerUsername: '',
        usernames: [],
        expectedTotal: 0,
        updatedAt: 0
      };
      await writeKey(STORAGE_KEYS.FOLLOWERS_SNAPSHOT, empty);
      return empty;
    },

    async getTotalStats() {
      const saved = await readKey(STORAGE_KEYS.TOTAL_STATS, null);
      return {
        totalUnfollowed: Math.max(0, Number(saved?.totalUnfollowed) || 0),
        totalKeptMutuals: Math.max(0, Number(saved?.totalKeptMutuals) || 0)
      };
    },

    async incrementTotalStats({ unfollowedDelta = 0, keptMutualsDelta = 0 } = {}) {
      const current = await this.getTotalStats();
      const next = {
        totalUnfollowed: current.totalUnfollowed + Math.max(0, Number(unfollowedDelta) || 0),
        totalKeptMutuals: current.totalKeptMutuals + Math.max(0, Number(keptMutualsDelta) || 0)
      };
      await writeKey(STORAGE_KEYS.TOTAL_STATS, next);
      return next;
    },

    async getUiState() {
      const saved = await readKey(STORAGE_KEYS.UI_STATE, null);
      return {
        minimized: Boolean(saved?.minimized),
        settingsExpanded: Boolean(saved?.settingsExpanded),
        logsExpanded: saved?.logsExpanded !== false,
        theme: saved?.theme === 'dark' ? 'dark' : 'light'
      };
    },

    async saveUiState(partial) {
      const current = await this.getUiState();
      const next = {
        ...current,
        ...partial,
        theme: (partial?.theme ?? current.theme) === 'dark' ? 'dark' : 'light'
      };
      await writeKey(STORAGE_KEYS.UI_STATE, next);
      return next;
    }
  };
}

function getChromeLocalStorage() {
  if (typeof globalThis !== 'undefined' && globalThis.chrome?.storage?.local) {
    return globalThis.chrome.storage.local;
  }
  return null;
}
