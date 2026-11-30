import {
  ACTION_DECISION,
  DEFAULT_SETTINGS,
  ENGINE_STATUS,
  RUNTIME_LIMITS
} from '../constants/config.js';
import {
  classifyFollowingCandidate,
  normalizeUsername,
  parseWhitelist
} from './classifier.js';
import {
  abortableSleep,
  computeActionDelayMs,
  computeMicroDelayMs,
  hasReachedSessionLimit,
  shouldTakeBatchCooldown
} from './pacing.js';
import { createSettingsStore, sanitizeSettings } from './storage.js';

function formatUserLabel(row) {
  if (row.username && row.displayName && row.displayName.toLowerCase() !== row.username.toLowerCase()) {
    return `@${row.username} (${row.displayName})`;
  }
  return row.username ? `@${row.username}` : (row.displayName || 'tài khoản');
}

function formatTimeStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * State Machine 2 Pha dành riêng cho Instagram Web:
 * - Pha 1 (`SCANNING_FOLLOWERS`): Mở mục "Người theo dõi", cuộn quét toàn bộ @username,
 *   kiểm tra độ đầy đủ để tránh xóa nhầm follower thật do mạng lag, rồi lưu vào storage.
 * - Pha 2 (`UNFOLLOWING`): Đóng modal cũ, mở "Đang theo dõi", đối chiếu từng người với tập
 *   Follower đã lưu -> bỏ qua người theo dõi mình, thực hiện hủy 2 bước với người còn lại.
 */
export function createInstagramUnfollowEngine({
  dom,
  settingsStore = createSettingsStore(),
  onStateChange = () => {},
  onLog = () => {},
  randomFn = Math.random,
  timing = {}
} = {}) {
  const limits = { ...RUNTIME_LIMITS, ...timing };

  let status = ENGINE_STATUS.IDLE;
  let activePhase = 'NONE'; // 'NONE' | 'SCAN_FOLLOWERS' | 'UNFOLLOW'
  let statusMessage = 'Sẵn sàng. Hãy mở trang Hồ sơ Instagram của bạn rồi bấm Bắt đầu.';
  let settings = sanitizeSettings(DEFAULT_SETTINGS);
  let totalStats = { totalUnfollowed: 0, totalKeptMutuals: 0 };
  let followersSnapshot = { ownerUsername: '', usernames: [], expectedTotal: 0, updatedAt: 0 };
  let stats = createEmptySessionStats();
  let countdownMs = 0;
  let countdownTotalMs = 0;
  let logs = [];
  let initialized = false;

  let runController = null;
  let activeLoopPromise = null;
  let resumeConfig = { continueToUnfollow: true, forceRescan: false };

  // Tập đánh dấu phiên đang chạy (giữ nguyên khi Pause -> Resume)
  let collectedFollowers = new Set();
  let processedFollowingKeys = new Set();
  let consecutiveFailures = 0;
  let rateLimitWaves = 0;
  let recentFailedRows = [];

  function createEmptySessionStats() {
    return {
      followersScanned: 0,
      followersExpected: 0,
      followingExpected: 0,
      unfollowed: 0,
      skippedMutuals: 0,
      skippedWhitelist: 0,
      skippedAlready: 0,
      scannedFollowing: 0,
      startedAt: 0
    };
  }

  function getSnapshot() {
    const profile = safeReadProfileContext();
    return {
      status,
      activePhase,
      statusMessage,
      ownerUsername: profile.ownerUsername || followersSnapshot.ownerUsername || '',
      settings: { ...settings },
      followersCache: {
        ownerUsername: followersSnapshot.ownerUsername,
        count: followersSnapshot.usernames.length,
        expectedTotal: followersSnapshot.expectedTotal,
        updatedAt: followersSnapshot.updatedAt,
        matchesCurrentProfile:
          followersSnapshot.usernames.length > 0 &&
          (!profile.ownerUsername ||
            !followersSnapshot.ownerUsername ||
            profile.ownerUsername === followersSnapshot.ownerUsername)
      },
      stats: { ...stats },
      totalStats: { ...totalStats },
      countdownMs,
      countdownTotalMs,
      logs: logs.slice()
    };
  }

  function safeReadProfileContext() {
    try {
      return dom?.getProfileContext?.() || {
        ownerUsername: '',
        followersCount: 0,
        followingCount: 0
      };
    } catch {
      return { ownerUsername: '', followersCount: 0, followingCount: 0 };
    }
  }

  function emitState() {
    onStateChange(getSnapshot());
  }

  function pushLog(type, text) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      time: formatTimeStamp(),
      type,
      text
    };
    logs = [entry, ...logs].slice(0, limits.MAX_LOG_ENTRIES);
    onLog(entry);
    emitState();
  }

  function setState(nextStatus, nextMessage) {
    status = nextStatus;
    if (typeof nextMessage === 'string') {
      statusMessage = nextMessage;
    }
    emitState();
  }

  function setCountdown(remainingMs, totalMs = countdownTotalMs) {
    countdownMs = Math.max(0, Math.round(remainingMs));
    countdownTotalMs = Math.max(0, Math.round(totalMs));
    emitState();
  }

  function resetUnfollowTracking() {
    processedFollowingKeys = new Set();
    consecutiveFailures = 0;
    rateLimitWaves = 0;
    recentFailedRows = [];
    stats.unfollowed = 0;
    stats.skippedMutuals = 0;
    stats.skippedWhitelist = 0;
    stats.skippedAlready = 0;
    stats.scannedFollowing = 0;
    stats.startedAt = 0;
    countdownMs = 0;
    countdownTotalMs = 0;
  }

  async function init() {
    if (initialized) {
      return getSnapshot();
    }
    settings = await settingsStore.getSettings();
    totalStats = await settingsStore.getTotalStats();
    followersSnapshot = await settingsStore.getFollowersSnapshot();

    const profile = safeReadProfileContext();
    stats.followersExpected = profile.followersCount || followersSnapshot.expectedTotal || 0;
    stats.followingExpected = profile.followingCount || 0;
    stats.followersScanned = followersSnapshot.usernames.length;

    initialized = true;
    emitState();
    return getSnapshot();
  }

  async function updateSettings(partial) {
    settings = await settingsStore.saveSettings(partial);
    emitState();
    return settings;
  }

  async function clearFollowersCache() {
    followersSnapshot = await settingsStore.clearFollowersSnapshot();
    collectedFollowers = new Set();
    stats.followersScanned = 0;
    pushLog('info', 'Đã xóa danh sách Người theo dõi lưu tạm. Lần chạy tới sẽ quét mới lại từ đầu.');
    emitState();
  }

  function pauseInternal(message, logType = 'warn') {
    if (runController) {
      runController.abort();
      runController = null;
    }
    dom.clearActiveDecorations?.();
    setCountdown(0, 0);
    setState(ENGINE_STATUS.PAUSED, message);
    pushLog(logType, message);
  }

  function checkSecurityBlock() {
    const check = dom.hasSecurityOrActionBlock?.();
    if (check?.blocked) {
      pauseInternal(check.reason, 'error');
      return true;
    }
    return false;
  }

  /**
   * Đóng modal đang mở (nếu khác loại cần mở) và chờ đóng hoàn toàn trước khi mở modal mới.
   */
  async function closeModalAndWait(modalEl, signal) {
    if (!modalEl) {
      return true;
    }
    dom.closeListModal(modalEl);
    const deadline = Date.now() + limits.MODAL_CLOSE_TIMEOUT_MS;
    while (Date.now() <= deadline) {
      if (signal.aborted) {
        return false;
      }
      if (!dom.findListModal()) {
        return true;
      }
      const slept = await abortableSleep(limits.MODAL_POLL_INTERVAL_MS, {
        signal,
        tickIntervalMs: limits.MODAL_POLL_INTERVAL_MS
      });
      if (!slept) {
        return false;
      }
    }
    return !dom.findListModal();
  }

  /**
   * Đảm bảo đúng loại modal ('followers' hoặc 'following') đã mở trên trang.
   */
  async function ensureModalKindOpen(targetKind, signal) {
    const current = dom.findListModal();
    if (current && current.kind === targetKind) {
      return current.modalEl;
    }

    // Nếu đang mở nhầm modal kia -> đóng trước rồi mở đúng modal
    if (current && current.modalEl) {
      await closeModalAndWait(current.modalEl, signal);
      if (signal.aborted) {
        return null;
      }
      if (!(await abortableSleep(350, { signal, tickIntervalMs: 120 }))) {
        return null;
      }
    }

    const clicked = targetKind === 'followers'
      ? dom.openFollowersModal()
      : dom.openFollowingModal();
    if (!clicked) {
      return null;
    }

    const deadline = Date.now() + limits.MODAL_OPEN_TIMEOUT_MS;
    while (Date.now() <= deadline) {
      if (signal.aborted) {
        return null;
      }
      const found = dom.findListModal();
      if (found && (found.kind === targetKind || found.kind === 'unknown')) {
        return found.modalEl;
      }
      const slept = await abortableSleep(limits.MODAL_POLL_INTERVAL_MS, {
        signal,
        tickIntervalMs: limits.MODAL_POLL_INTERVAL_MS
      });
      if (!slept) {
        return null;
      }
    }

    const finalFound = dom.findListModal();
    return finalFound && (finalFound.kind === targetKind || finalFound.kind === 'unknown')
      ? finalFound.modalEl
      : null;
  }

  /**
   * PHA 1: Quét toàn bộ danh sách "Người theo dõi" và lưu lại vào storage.
   * Trả về true nếu đã quét đạt ngưỡng an toàn, false nếu bị dừng/thiếu dữ liệu.
   */
  async function runScanFollowersPhase(signal, { continueToUnfollow = true } = {}) {
    activePhase = 'SCAN_FOLLOWERS';
    const profile = safeReadProfileContext();
    if (profile.followersCount > 0) {
      stats.followersExpected = profile.followersCount;
    }
    if (profile.followingCount > 0) {
      stats.followingExpected = profile.followingCount;
    }

    setState(
      ENGINE_STATUS.SCANNING_FOLLOWERS,
      'Pha 1/2: Đang mở danh sách "Người theo dõi" để quét và lưu lại...'
    );
    pushLog('info', 'Bắt đầu Pha 1: Mở mục "Người theo dõi" để quét danh sách cần giữ lại.');

    const modalEl = await ensureModalKindOpen('followers', signal);
    if (signal.aborted) {
      return false;
    }
    if (!modalEl) {
      setState(
        ENGINE_STATUS.ERROR,
        'Không tìm thấy mục "người theo dõi". Hãy mở trang Hồ sơ Instagram của bạn rồi bấm Bắt đầu.'
      );
      pushLog('error', 'Không mở được popup "Người theo dõi" trên trang hiện tại.');
      return false;
    }

    let emptyScrolls = 0;
    let spinnerWaits = 0;
    let reachedSuggestedEnd = false;

    while (!signal.aborted) {
      if (checkSecurityBlock()) {
        return false;
      }

      const activeModal = dom.findListModal()?.modalEl || modalEl;
      const rows = dom.getModalUserRows(activeModal, { requireFollowButton: false });
      const prevSize = collectedFollowers.size;

      for (const row of rows) {
        if (row.username) {
          collectedFollowers.add(row.username);
        }
      }

      stats.followersScanned = collectedFollowers.size;
      const expected = stats.followersExpected;
      const hasSuggestedBoundary = Boolean(dom.findSuggestedBoundaryElement?.(activeModal));
      if (hasSuggestedBoundary) {
        reachedSuggestedEnd = true;
      }

      if (collectedFollowers.size > prevSize) {
        emptyScrolls = 0;
        spinnerWaits = 0;
        const expectedLabel = expected > 0 ? `/${expected.toLocaleString('en-US')}` : '';
        setState(
          ENGINE_STATUS.SCANNING_FOLLOWERS,
          `Pha 1/2: Đã quét ${collectedFollowers.size.toLocaleString('en-US')}${expectedLabel} Người theo dõi...`
        );

        // Nếu đã quét đủ đúng tổng số header hiển thị -> kết thúc Pha 1 ngay
        if (expected > 0 && collectedFollowers.size >= expected) {
          break;
        }
      } else {
        const isLoading = Boolean(dom.hasLoadingSpinner?.(activeModal));
        if (isLoading && spinnerWaits < 12) {
          spinnerWaits += 1;
          setState(
            ENGINE_STATUS.SCANNING_FOLLOWERS,
            `Pha 1/2: Đang chờ Instagram tải thêm Người theo dõi (${collectedFollowers.size})...`
          );
        } else {
          emptyScrolls += 1;
          if (hasSuggestedBoundary && emptyScrolls >= 2) {
            break;
          }
          if (emptyScrolls >= limits.FOLLOWER_EMPTY_SCROLL_RETRIES) {
            break;
          }
          setState(
            ENGINE_STATUS.SCANNING_FOLLOWERS,
            `Pha 1/2: Đang cuộn kiểm tra cuối danh sách (${emptyScrolls}/${limits.FOLLOWER_EMPTY_SCROLL_RETRIES}) — đã lưu ${collectedFollowers.size}...`
          );
        }
      }

      const scrollContainer = dom.findScrollContainer(activeModal);
      dom.scrollModalDown(scrollContainer, emptyScrolls);

      const scrollWaitMs = computeMicroDelayMs(
        limits.FOLLOWER_SCROLL_MIN_MS,
        limits.FOLLOWER_SCROLL_MAX_MS,
        randomFn
      );
      const slept = await abortableSleep(scrollWaitMs, {
        signal,
        onTick: (rem) => setCountdown(rem, scrollWaitMs)
      });
      if (!slept) {
        return false;
      }
    }

    if (signal.aborted) {
      return false;
    }

    const scannedCount = collectedFollowers.size;
    const expected = stats.followersExpected;

    if (scannedCount === 0 && expected > 0) {
      setState(
        ENGINE_STATUS.ERROR,
        'Không đọc được tài khoản nào trong popup "Người theo dõi". Hãy thử tải lại trang Instagram rồi chạy lại.'
      );
      pushLog('error', 'Pha 1 thất bại: 0 người theo dõi được tìm thấy dù trang báo có follower.');
      return false;
    }

    // Lưu bền vững danh sách Người theo dõi đã quét được
    followersSnapshot = await settingsStore.saveFollowersSnapshot({
      ownerUsername: profile.ownerUsername,
      usernames: Array.from(collectedFollowers),
      expectedTotal: expected
    });

    // Kiểm tra ngưỡng đầy đủ an toàn: không tự động xóa nếu quét thiếu quá nhiều do mạng lag
    const minSafeCount = Math.floor(expected * limits.FOLLOWER_MIN_COMPLETENESS_RATIO);
    if (continueToUnfollow && expected >= 20 && !reachedSuggestedEnd && scannedCount < minSafeCount) {
      pauseInternal(
        `Mới quét được ${scannedCount}/${expected} Người theo dõi (dưới ${Math.round(limits.FOLLOWER_MIN_COMPLETENESS_RATIO * 100)}%). Đã lưu tạm để tránh xóa nhầm follower — bấm "Tiếp tục" để quét thêm hoặc "Bỏ theo dõi từ bản lưu" nếu danh sách đã đủ.`,
        'warn'
      );
      return false;
    }

    pushLog(
      'success',
      `Pha 1 hoàn tất: Đã lưu ${followersSnapshot.usernames.length.toLocaleString('en-US')} Người theo dõi cần giữ lại.`
    );

    if (!continueToUnfollow) {
      setCountdown(0, 0);
      activePhase = 'NONE';
      setState(
        ENGINE_STATUS.COMPLETED,
        `Đã quét & lưu xong ${followersSnapshot.usernames.length.toLocaleString('en-US')} Người theo dõi. Bấm "Bỏ theo dõi ngay" để bắt đầu Pha 2.`
      );
      return true;
    }

    // Đóng modal "Người theo dõi" trước khi chuyển sang "Đang theo dõi"
    setState(
      ENGINE_STATUS.SCANNING_FOLLOWERS,
      'Đã lưu đủ Người theo dõi. Đang chuyển sang danh sách "Đang theo dõi"...'
    );
    const openModal = dom.findListModal();
    if (openModal?.modalEl) {
      await closeModalAndWait(openModal.modalEl, signal);
    }
    if (signal.aborted) {
      return false;
    }

    const transitionMs = computeMicroDelayMs(600, 1000, randomFn);
    if (!(await abortableSleep(Math.min(transitionMs, limits.FOLLOWING_SCROLL_SETTLE_MS), { signal }))) {
      return false;
    }

    return true;
  }

  /**
   * PHA 2: Mở danh sách "Đang theo dõi", bỏ qua tất cả tài khoản nằm trong tập Follower đã lưu
   * và thực hiện bỏ theo dõi 2 bước an toàn cho những tài khoản còn lại.
   */
  async function runUnfollowPhase(signal) {
    activePhase = 'UNFOLLOW';
    const profile = safeReadProfileContext();
    if (profile.followingCount > 0) {
      stats.followingExpected = profile.followingCount;
    }

    const followersSet = new Set(followersSnapshot.usernames.map(normalizeUsername).filter(Boolean));
    if (settings.skipMutuals !== false && followersSet.size === 0 && (profile.followersCount > 0 || stats.followersExpected > 0)) {
      setState(
        ENGINE_STATUS.ERROR,
        'Chưa có dữ liệu Người theo dõi đã lưu. Hãy bấm "Quét Follower & Bắt đầu" để tránh bỏ theo dõi nhầm người đang theo dõi bạn.'
      );
      pushLog('error', 'Từ chối chạy Pha 2 khi chưa có danh sách Người theo dõi.');
      return;
    }

    setState(
      ENGINE_STATUS.UNFOLLOWING,
      `Pha 2/2: Đang mở danh sách "Đang theo dõi" (đang bảo vệ ${followersSet.size.toLocaleString('en-US')} Follower)...`
    );

    const modalEl = await ensureModalKindOpen('following', signal);
    if (signal.aborted) {
      return;
    }
    if (!modalEl) {
      setState(
        ENGINE_STATUS.ERROR,
        'Không tìm thấy mục "đang theo dõi". Hãy mở trang Hồ sơ Instagram của bạn rồi bấm Bắt đầu.'
      );
      pushLog('error', 'Không mở được popup "Đang theo dõi" trên trang hiện tại.');
      return;
    }

    if (!stats.startedAt) {
      stats.startedAt = Date.now();
    }
    pushLog(
      'info',
      `Bắt đầu Pha 2: Lọc & bỏ theo dõi (giữ lại ${followersSet.size.toLocaleString('en-US')} Người theo dõi).`
    );

    let emptyScrolls = 0;

    while (!signal.aborted) {
      if (checkSecurityBlock()) {
        return;
      }

      const activeModal = dom.findListModal()?.modalEl || modalEl;
      const rows = dom.getModalUserRows(activeModal, { requireFollowButton: true });
      const nextRow = rows.find((row) => row.username && !processedFollowingKeys.has(row.username));

      if (!nextRow) {
        const hasSuggestedBoundary = Boolean(dom.findSuggestedBoundaryElement?.(activeModal));
        const isLoading = Boolean(dom.hasLoadingSpinner?.(activeModal));

        if (!isLoading && ((hasSuggestedBoundary && emptyScrolls >= 2) || emptyScrolls >= limits.FOLLOWING_EMPTY_SCROLL_RETRIES)) {
          setCountdown(0, 0);
          activePhase = 'NONE';
          setState(
            ENGINE_STATUS.COMPLETED,
            `Hoàn tất! Đã bỏ theo dõi ${stats.unfollowed} tài khoản và giữ lại ${stats.skippedMutuals} người theo dõi bạn.`
          );
          pushLog('success', 'Đã duyệt hết danh sách "Đang theo dõi" và hoàn tất phiên.');
          return;
        }

        emptyScrolls += 1;
        const scrollContainer = dom.findScrollContainer(activeModal);
        dom.scrollModalDown(scrollContainer, emptyScrolls - 1);
        setState(
          ENGINE_STATUS.UNFOLLOWING,
          `Pha 2/2: Đang kéo xuống tải thêm danh sách (${emptyScrolls}/${limits.FOLLOWING_EMPTY_SCROLL_RETRIES})...`
        );

        const waited = await abortableSleep(limits.FOLLOWING_SCROLL_SETTLE_MS, {
          signal,
          onTick: (rem) => setCountdown(rem, limits.FOLLOWING_SCROLL_SETTLE_MS)
        });
        if (!waited) {
          return;
        }
        continue;
      }

      emptyScrolls = 0;
      stats.scannedFollowing += 1;
      dom.scrollRowIntoView(nextRow.rowEl);

      const whitelistSet = parseWhitelist(settings.whitelistRaw);
      const decision = classifyFollowingCandidate(nextRow, {
        followersSet,
        whitelistSet,
        skipMutuals: settings.skipMutuals,
        includeRequested: settings.includeRequested
      });
      const userLabel = formatUserLabel(nextRow);

      if (decision.action === ACTION_DECISION.SKIP_MUTUAL) {
        processedFollowingKeys.add(nextRow.username);
        stats.skippedMutuals += 1;
        totalStats = await settingsStore.incrementTotalStats({ keptMutualsDelta: 1 });
        dom.decorateRow(nextRow.rowEl, 'mutual');
        pushLog('mutual', `Giữ lại (theo dõi bạn): ${userLabel}`);

        const scanPause = computeMicroDelayMs(limits.MUTUAL_SCAN_MIN_MS, limits.MUTUAL_SCAN_MAX_MS, randomFn);
        if (!(await abortableSleep(Math.min(scanPause, limits.FOLLOWING_SCROLL_SETTLE_MS), { signal }))) {
          return;
        }
        continue;
      }

      if (decision.action === ACTION_DECISION.SKIP_WHITELIST) {
        processedFollowingKeys.add(nextRow.username);
        stats.skippedWhitelist += 1;
        dom.decorateRow(nextRow.rowEl, 'whitelist');
        pushLog('mutual', `Giữ lại (Whitelist): ${userLabel}`);
        continue;
      }

      if (
        decision.action === ACTION_DECISION.SKIP_NOT_FOLLOWING ||
        decision.action === ACTION_DECISION.SKIP_UNKNOWN
      ) {
        processedFollowingKeys.add(nextRow.username);
        stats.skippedAlready += 1;
        emitState();
        continue;
      }

      // Thực hiện bỏ theo dõi 2 bước ("Đang theo dõi" -> xác nhận "Bỏ theo dõi")
      dom.decorateRow(nextRow.rowEl, 'active');
      setState(ENGINE_STATUS.UNFOLLOWING, `Đang bỏ theo dõi ${userLabel}...`);

      const prePause = computeMicroDelayMs(limits.PRE_CLICK_MIN_MS, limits.PRE_CLICK_MAX_MS, randomFn);
      if (!(await abortableSleep(prePause, { signal }))) {
        dom.decorateRow(nextRow.rowEl, null);
        return;
      }

      const verified = await dom.performTwoStepUnfollow(nextRow, {
        signal,
        timing: limits,
        randomFn
      });

      if (signal.aborted) {
        dom.decorateRow(nextRow.rowEl, null);
        return;
      }

      if (checkSecurityBlock()) {
        dom.decorateRow(nextRow.rowEl, 'error');
        return;
      }

      if (!verified) {
        consecutiveFailures += 1;
        processedFollowingKeys.add(nextRow.username);
        recentFailedRows.push(nextRow);
        dom.decorateRow(nextRow.rowEl, 'error');
        pushLog(
          'warn',
          `Chưa xác nhận được bỏ theo dõi ${userLabel} (lần ${consecutiveFailures}/${limits.MAX_CONSECUTIVE_FAILURES}).`
        );

        if (consecutiveFailures >= limits.MAX_CONSECUTIVE_FAILURES) {
          const maxWaves = Math.max(0, Number(limits.MAX_RATE_LIMIT_WAVES ?? 1));
          const backoffMs = Math.max(0, Number(limits.RATE_LIMIT_BACKOFF_MS ?? 180000));

          if (rateLimitWaves < maxWaves && backoffMs > 0) {
            rateLimitWaves += 1;
            consecutiveFailures = 0;
            for (const failed of recentFailedRows) {
              processedFollowingKeys.delete(failed.username);
              dom.decorateRow(failed.rowEl, null);
            }
            recentFailedRows = [];

            const sec = Math.round(backoffMs / 1000);
            setState(
              ENGINE_STATUS.COOLDOWN,
              `Instagram tạm chậm phản hồi — nghỉ hạ nhiệt ${sec}s rồi thử lại (đợt ${rateLimitWaves}/${maxWaves})...`
            );
            pushLog('warn', `Tự động nghỉ hạ nhiệt ${sec}s để bảo vệ tài khoản Instagram.`);

            const cooled = await abortableSleep(backoffMs, {
              signal,
              onTick: (rem) => {
                countdownMs = Math.max(0, Math.round(rem));
                countdownTotalMs = backoffMs;
                statusMessage = `Nghỉ hạ nhiệt chống giới hạn Instagram (${(countdownMs / 1000).toFixed(1)}s)...`;
                emitState();
              }
            });
            if (!cooled) {
              return;
            }
            continue;
          }

          pauseInternal(
            `Không thể xác nhận bỏ theo dõi sau ${limits.MAX_CONSECUTIVE_FAILURES} lượt liên tiếp (có thể Instagram đang giới hạn tạm thời). Đã tạm dừng an toàn — bạn nên nghỉ 15–30 phút.`,
            'error'
          );
          return;
        }

        const retryDelay = computeActionDelayMs(settings, randomFn);
        if (!(await sleepWithCountdown(retryDelay, signal, 'Chờ trước lượt kế tiếp'))) {
          return;
        }
        continue;
      }

      // Bỏ theo dõi thành công!
      consecutiveFailures = 0;
      rateLimitWaves = 0;
      recentFailedRows = [];
      processedFollowingKeys.add(nextRow.username);
      stats.unfollowed += 1;
      totalStats = await settingsStore.incrementTotalStats({ unfollowedDelta: 1 });
      dom.decorateRow(nextRow.rowEl, 'unfollowed');
      pushLog('success', `Đã bỏ theo dõi: ${userLabel}`);

      if (hasReachedSessionLimit(stats.unfollowed, settings)) {
        setCountdown(0, 0);
        activePhase = 'NONE';
        setState(
          ENGINE_STATUS.COMPLETED,
          `Đã đạt giới hạn an toàn trong phiên (${settings.maxUnfollowsPerSession} tài khoản). Danh sách Follower đã lưu vẫn được giữ nguyên cho lượt sau.`
        );
        pushLog('info', `Dừng tự động theo giới hạn an toàn: ${settings.maxUnfollowsPerSession} tài khoản/phiên.`);
        return;
      }

      if (shouldTakeBatchCooldown(stats.unfollowed, settings)) {
        const cooldownMs = settings.batchCooldownMs;
        const sec = Math.round(cooldownMs / 1000);
        setState(
          ENGINE_STATUS.COOLDOWN,
          `Nghỉ giải lao ${sec}s sau đợt ${settings.batchSize} tài khoản để tránh giới hạn Instagram...`
        );
        pushLog('info', `Nghỉ giải lao ${sec} giây sau khi bỏ theo dõi ${stats.unfollowed} tài khoản.`);

        const cooledDown = await abortableSleep(cooldownMs, {
          signal,
          onTick: (rem) => {
            countdownMs = Math.max(0, Math.round(rem));
            countdownTotalMs = cooldownMs;
            statusMessage = `Nghỉ giải lao an toàn (${(countdownMs / 1000).toFixed(1)}s)...`;
            emitState();
          }
        });
        if (!cooledDown) {
          return;
        }
        continue;
      }

      const nextDelayMs = computeActionDelayMs(settings, randomFn);
      if (!(await sleepWithCountdown(nextDelayMs, signal, 'Làm từ từ — chờ lượt kế tiếp'))) {
        return;
      }
    }
  }

  async function sleepWithCountdown(durationMs, signal, label) {
    return abortableSleep(durationMs, {
      signal,
      onTick: (rem) => {
        countdownMs = Math.max(0, Math.round(rem));
        countdownTotalMs = durationMs;
        statusMessage = `${label} (${(countdownMs / 1000).toFixed(1)}s)...`;
        emitState();
      }
    });
  }

  async function runOrchestrator(signal, { forceRescan, continueToUnfollow, useSavedDirectly }) {
    try {
      const snap = getSnapshot();
      const hasValidCache = snap.followersCache.matchesCurrentProfile && followersSnapshot.usernames.length > 0;

      const shouldRunPhase1 =
        !useSavedDirectly &&
        (forceRescan || !hasValidCache || activePhase === 'SCAN_FOLLOWERS');

      if (shouldRunPhase1) {
        if (forceRescan || activePhase !== 'SCAN_FOLLOWERS') {
          collectedFollowers = new Set();
        }
        const phase1Ok = await runScanFollowersPhase(signal, { continueToUnfollow });
        if (!phase1Ok || !continueToUnfollow || signal.aborted) {
          return;
        }
      }

      if (continueToUnfollow && !signal.aborted) {
        await runUnfollowPhase(signal);
      }
    } catch (err) {
      if (!signal.aborted) {
        setState(ENGINE_STATUS.ERROR, `Lỗi ngoài dự kiến: ${err?.message || 'Không xác định'}`);
        pushLog('error', `Lỗi hệ thống: ${err?.message || String(err)}`);
      }
    } finally {
      if (runController?.signal === signal) {
        runController = null;
        activeLoopPromise = null;
      }
      dom.clearActiveDecorations?.();
      setCountdown(0, 0);
    }
  }

  async function startFullFlow({ forceRescan = false, useSavedDirectly = false } = {}) {
    if (!initialized) {
      await init();
    }
    if (activeLoopPromise) {
      return activeLoopPromise;
    }

    const resuming = status === ENGINE_STATUS.PAUSED && !forceRescan && !useSavedDirectly;
    if (!resuming) {
      resetUnfollowTracking();
      if (forceRescan) {
        activePhase = 'NONE';
        collectedFollowers = new Set();
      } else if (useSavedDirectly) {
        activePhase = 'UNFOLLOW';
      }
    }

    resumeConfig = { continueToUnfollow: true, forceRescan: false };
    runController = new AbortController();
    activeLoopPromise = runOrchestrator(runController.signal, {
      forceRescan,
      continueToUnfollow: true,
      useSavedDirectly
    });
    return activeLoopPromise;
  }

  async function scanFollowersOnly() {
    if (!initialized) {
      await init();
    }
    if (activeLoopPromise) {
      return activeLoopPromise;
    }

    activePhase = 'SCAN_FOLLOWERS';
    collectedFollowers = new Set();
    resumeConfig = { continueToUnfollow: false, forceRescan: false };
    runController = new AbortController();
    activeLoopPromise = runOrchestrator(runController.signal, {
      forceRescan: true,
      continueToUnfollow: false,
      useSavedDirectly: false
    });
    return activeLoopPromise;
  }

  function pause(reason = 'Đã tạm dừng. Bấm "Tiếp tục" để chạy tiếp đúng vị trí vừa dừng.') {
    if (
      status !== ENGINE_STATUS.SCANNING_FOLLOWERS &&
      status !== ENGINE_STATUS.UNFOLLOWING &&
      status !== ENGINE_STATUS.COOLDOWN
    ) {
      return;
    }
    pauseInternal(reason, 'info');
  }

  async function resume() {
    if (status !== ENGINE_STATUS.PAUSED) {
      return startFullFlow();
    }
    if (activeLoopPromise) {
      return activeLoopPromise;
    }
    runController = new AbortController();
    pushLog('info', activePhase === 'SCAN_FOLLOWERS' ? 'Tiếp tục quét danh sách Người theo dõi.' : 'Tiếp tục phiên bỏ theo dõi.');
    activeLoopPromise = runOrchestrator(runController.signal, {
      forceRescan: false,
      continueToUnfollow: resumeConfig.continueToUnfollow,
      useSavedDirectly: activePhase === 'UNFOLLOW'
    });
    return activeLoopPromise;
  }

  function stop() {
    if (runController) {
      runController.abort();
      runController = null;
    }
    activePhase = 'NONE';
    dom.clearActiveDecorations?.();
    setCountdown(0, 0);
    setState(ENGINE_STATUS.IDLE, 'Đã dừng phiên làm việc. Danh sách Người theo dõi đã lưu vẫn được giữ nguyên.');
    pushLog('info', 'Người dùng đã dừng phiên làm việc.');
  }

  function resetStats() {
    if (activeLoopPromise) {
      stop();
    }
    resetUnfollowTracking();
    logs = [];
    setState(ENGINE_STATUS.IDLE, 'Đã đặt lại số liệu phiên hiện tại.');
  }

  function clearLogs() {
    logs = [];
    emitState();
  }

  return {
    init,
    start: startFullFlow,
    startFullFlow,
    scanFollowersOnly,
    pause,
    resume,
    stop,
    resetStats,
    clearLogs,
    clearFollowersCache,
    updateSettings,
    getSnapshot
  };
}
