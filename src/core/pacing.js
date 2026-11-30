import { RUNTIME_LIMITS } from '../constants/config.js';

/**
 * Tính khoảng trễ ngẫu nhiên (ms) theo phân phối tam giác giữa minDelayMs và maxDelayMs.
 * Kẹp đáy an toàn tại MIN_ALLOWED_DELAY_MS để tránh spam request lên Instagram.
 */
export function computeActionDelayMs({ minDelayMs, maxDelayMs } = {}, randomFn = Math.random) {
  const safeMin = Math.max(
    RUNTIME_LIMITS.MIN_ALLOWED_DELAY_MS,
    Math.round(Number(minDelayMs) || 3200)
  );
  const safeMax = Math.max(safeMin, Math.round(Number(maxDelayMs) || safeMin + 2000));

  if (safeMax === safeMin) {
    return safeMin;
  }

  const factor = (clampUnit(randomFn()) + clampUnit(randomFn())) / 2;
  return Math.round(safeMin + factor * (safeMax - safeMin));
}

/**
 * Tính khoảng nghỉ ngắn tự nhiên (ví dụ: nhịp mắt trước khi bấm xác nhận Bỏ theo dõi
 * hoặc nhịp cuộn khi quét danh sách Người theo dõi).
 */
export function computeMicroDelayMs(minMs, maxMs, randomFn = Math.random) {
  const low = Math.max(0, Math.round(minMs));
  const high = Math.max(low, Math.round(maxMs));
  return Math.round(low + clampUnit(randomFn()) * (high - low));
}

export function shouldTakeBatchCooldown(unfollowedInSession, { batchSize, batchCooldownMs } = {}) {
  const count = Number(unfollowedInSession) || 0;
  const size = Math.floor(Number(batchSize) || 0);
  const cooldown = Number(batchCooldownMs) || 0;

  return count > 0 && size > 0 && cooldown > 0 && count % size === 0;
}

export function hasReachedSessionLimit(unfollowedInSession, { maxUnfollowsPerSession } = {}) {
  const count = Number(unfollowedInSession) || 0;
  const limit = Math.floor(Number(maxUnfollowsPerSession) || 0);

  return limit > 0 && count >= limit;
}

/**
 * Hẹn giờ dùng setTimeout + Date.now() (vẫn chạy ổn định khi tab Instagram ở nền),
 * hỗ trợ hủy tức thì qua AbortSignal và gọi onTick cho đồng hồ đếm ngược.
 */
export function abortableSleep(ms, { signal, onTick, tickIntervalMs = 250 } = {}) {
  const duration = Math.max(0, Math.round(Number(ms) || 0));

  if (signal?.aborted) {
    return Promise.resolve(false);
  }
  if (duration === 0) {
    if (typeof onTick === 'function') {
      onTick(0);
    }
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const endAt = Date.now() + duration;
    let timerId = null;
    let settled = false;

    const cleanup = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    const finish = (completed) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (typeof onTick === 'function') {
        onTick(0);
      }
      resolve(completed);
    };

    const handleAbort = () => finish(false);

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    const scheduleNext = () => {
      if (settled) {
        return;
      }
      const remaining = Math.max(0, endAt - Date.now());
      if (typeof onTick === 'function') {
        onTick(remaining);
      }
      if (remaining <= 0) {
        finish(true);
        return;
      }
      const step = Math.min(remaining, Math.max(50, tickIntervalMs));
      timerId = setTimeout(scheduleNext, step);
    };

    scheduleNext();
  });
}

function clampUnit(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) {
    return 0.5;
  }
  return Math.min(1, Math.max(0, n));
}
