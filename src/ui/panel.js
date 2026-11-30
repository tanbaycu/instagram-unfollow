import { ENGINE_STATUS, SPEED_PRESETS, STORAGE_KEYS } from '../constants/config.js';
import { EDITORIAL_FONTS_HREF, PAGE_HIGHLIGHT_CSS, SHADOW_PANEL_CSS } from './styles.js';

const ROOT_ID = 'instagram-safe-unfollow-root';
const PAGE_STYLE_ID = 'ig-unfollow-page-highlight';
const FONT_LINK_ID = 'ig-unfollow-editorial-fonts';
const MOBILE_BREAKPOINT_PX = 520;

const STATUS_BADGES = {
  [ENGINE_STATUS.IDLE]: 'READY',
  [ENGINE_STATUS.SCANNING_FOLLOWERS]: 'SCANNING',
  [ENGINE_STATUS.UNFOLLOWING]: 'ACTIVE',
  [ENGINE_STATUS.COOLDOWN]: 'COOLING',
  [ENGINE_STATUS.PAUSED]: 'PAUSED',
  [ENGINE_STATUS.COMPLETED]: 'DONE',
  [ENGINE_STATUS.ERROR]: 'ALERT'
};

const LOG_CHIP_LABELS = {
  success: 'BỎ',
  mutual: 'GIỮ',
  warn: 'CHÚ Ý',
  error: 'LỖI',
  info: 'TIN'
};

/**
 * Ước tính thời gian còn lại (ETA) cho Pha 2 bỏ theo dõi.
 */
export function estimateRemainingText(snapshot) {
  if (!snapshot) {
    return '';
  }
  const { status, stats, settings } = snapshot;
  if (status !== ENGINE_STATUS.UNFOLLOWING && status !== ENGINE_STATUS.COOLDOWN) {
    return '';
  }

  let remaining = 0;
  if ((stats?.followingExpected || 0) > 0) {
    remaining = Math.max(0, stats.followingExpected - (stats.scannedFollowing || 0));
  } else if ((settings?.maxUnfollowsPerSession || 0) > 0) {
    remaining = Math.max(0, settings.maxUnfollowsPerSession - (stats?.unfollowed || 0));
  }

  if (remaining <= 0) {
    return '';
  }

  const avgStepSec = ((Number(settings.minDelayMs) + Number(settings.maxDelayMs)) / 2 + 650) / 1000;
  const cooldownPerItemSec = settings.batchSize > 0
    ? (Number(settings.batchCooldownMs) / 1000) / Number(settings.batchSize)
    : 0;
  const totalSec = Math.round(remaining * (avgStepSec + cooldownPerItemSec));

  if (totalSec < 60) {
    return '< 1p';
  }
  const totalMin = Math.round(totalSec / 60);
  if (totalMin < 60) {
    return `~${totalMin}p`;
  }
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `~${hours}g ${mins}p` : `~${hours}g`;
}

function ensurePageAssets(doc) {
  const head = doc.head || doc.documentElement;
  if (!head) {
    return;
  }
  if (!doc.getElementById(PAGE_STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = PAGE_STYLE_ID;
    style.textContent = PAGE_HIGHLIGHT_CSS;
    head.appendChild(style);
  }
  if (!doc.getElementById(FONT_LINK_ID)) {
    const link = doc.createElement('link');
    link.id = FONT_LINK_ID;
    link.rel = 'stylesheet';
    link.href = EDITORIAL_FONTS_HREF;
    head.appendChild(link);
  }
}

/**
 * Khởi tạo bảng điều khiển nổi `instagram://unfollow` cô lập bằng Shadow DOM.
 * Hiển thị rõ tiến trình 2 Pha: (01) Quét & lưu Người theo dõi -> (02) Lọc & Bỏ theo dõi 2 bước.
 */
export function mountControlPanel({ engine, settingsStore, doc = document, win = window }) {
  ensurePageAssets(doc);

  let host = doc.getElementById(ROOT_ID);
  if (host) {
    host.remove();
  }

  host = doc.createElement('div');
  host.id = ROOT_ID;
  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = doc.createElement('style');
  styleEl.textContent = SHADOW_PANEL_CSS;
  shadow.appendChild(styleEl);

  const dock = doc.createElement('aside');
  dock.className = 'dock';
  dock.setAttribute('data-theme', 'light');
  dock.setAttribute('aria-label', 'Bảng điều khiển Instagram Safe Unfollow');

  dock.innerHTML = `
    <button type="button" class="mini-bar" data-ref="miniBar" aria-label="Mở rộng bảng điều khiển Instagram Unfollow">
      <span class="mini-dot" data-ref="miniDot" data-state="IDLE"></span>
      <span class="mini-text" data-ref="miniText">instagram://unfollow · READY</span>
      <span class="mini-expand" aria-hidden="true">+</span>
    </button>

    <section class="window" role="region" aria-label="Cửa sổ quản lý bỏ theo dõi Instagram">
      <div class="window-ambient" aria-hidden="true"></div>

      <header class="window-chrome" data-ref="dragHandle" title="Kéo để di chuyển · Nhấp đúp để về góc mặc định">
        <div class="chrome-left">
          <span class="chrome-dots" aria-hidden="true">
            <span class="chrome-dot"></span>
            <span class="chrome-dot"></span>
            <span class="chrome-dot"></span>
          </span>
          <span class="brand-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
              <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" stroke-width="2.2" />
              <circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2.2" />
              <circle cx="17.2" cy="6.8" r="1.2" fill="currentColor" />
            </svg>
          </span>
          <span class="brand-uri">instagram://unfollow</span>
        </div>

        <div class="chrome-right">
          <span class="status-badge" data-ref="statusBadge" data-state="IDLE">
            <span class="status-dot"></span>
            <span data-ref="statusLabel">READY</span>
          </span>
          <button type="button" class="chrome-btn" data-ref="themeToggleBtn" aria-label="Đổi giao diện Sáng hoặc Tối" title="Đổi giao diện Sáng / Tối">
            <svg data-ref="iconMoon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
            <svg data-ref="iconSun" class="is-hidden-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="4.5" />
              <line x1="12" y1="2" x2="12" y2="4.5" />
              <line x1="12" y1="19.5" x2="12" y2="22" />
              <line x1="4.93" y1="4.93" x2="6.7" y2="6.7" />
              <line x1="17.3" y1="17.3" x2="19.07" y2="19.07" />
              <line x1="2" y1="12" x2="4.5" y2="12" />
              <line x1="19.5" y1="12" x2="22" y2="12" />
              <line x1="4.93" y1="19.07" x2="6.7" y2="17.3" />
              <line x1="17.3" y1="6.7" x2="19.07" y2="4.93" />
            </svg>
          </button>
          <button type="button" class="chrome-btn" data-ref="minimizeBtn" aria-label="Thu gọn bảng điều khiển" title="Thu gọn (Alt+U)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <path d="M6 12h12" />
            </svg>
          </button>
        </div>
      </header>

      <div class="workspace">
        <div class="editorial-head">
          <div class="meta-row">
            <span class="protocol-tag">protocol: ig_two_phase_v1</span>
            <span class="target-meta" data-ref="targetMeta">2-STEP SAFE</span>
          </div>
          <h2 class="editorial-title">dọn danh sách đang theo dõi.</h2>
        </div>

        <div class="pipeline" aria-label="Quy trình 2 bước">
          <div class="step-card" data-ref="step1Card" data-state="idle">
            <span class="step-kicker">BƯỚC 01 · QUÉT</span>
            <span class="step-label" data-ref="step1Label">Người theo dõi: 0</span>
          </div>
          <div class="step-card" data-ref="step2Card" data-state="idle">
            <span class="step-kicker">BƯỚC 02 · LỌC</span>
            <span class="step-label" data-ref="step2Label">Bỏ theo dõi: 0</span>
          </div>
        </div>

        <div class="bento-grid">
          <div class="bento-card" style="--index: 0;">
            <span class="bento-kicker">01. FOLLOWER</span>
            <div class="bento-value-row">
              <span class="bento-value" data-ref="statFollowers">0</span>
            </div>
            <span class="bento-pill is-muted" data-ref="cachePill">CHƯA LƯU</span>
          </div>

          <div class="bento-card" style="--index: 1;">
            <span class="bento-kicker">02. ĐÃ BỎ</span>
            <div class="bento-value-row">
              <span class="bento-value" data-ref="statUnfollowed">0</span>
              <span class="bento-sub" data-ref="statLimitSub">/ 250</span>
            </div>
          </div>

          <div class="bento-card" style="--index: 2;">
            <span class="bento-kicker">03. GIỮ LẠI</span>
            <div class="bento-value-row">
              <span class="bento-value" data-ref="statMutuals">0</span>
            </div>
            <span class="bento-pill is-green">THEO DÕI BẠN</span>
          </div>
        </div>

        <div class="breakdown" aria-label="Phân bổ kết quả phiên">
          <div class="breakdown-head">
            <span>// PHÂN BỔ PHIÊN</span>
            <span class="breakdown-rate" data-ref="rateMeta">-- /PHÚT</span>
          </div>
          <div class="stack-bar" aria-hidden="true">
            <span class="stack-seg is-unfollowed" data-ref="segUnfollowed"></span>
            <span class="stack-seg is-mutual" data-ref="segMutual"></span>
            <span class="stack-seg is-skipped" data-ref="segSkipped"></span>
            <span class="stack-seg is-rest" data-ref="segRest"></span>
          </div>
          <div class="legend">
            <span class="legend-item"><i class="legend-dot is-unfollowed"></i>Bỏ <b data-ref="lgUnfollowed">0</b></span>
            <span class="legend-item"><i class="legend-dot is-mutual"></i>Giữ <b data-ref="lgMutual">0</b></span>
            <span class="legend-item"><i class="legend-dot is-skipped"></i>Qua <b data-ref="lgSkipped">0</b></span>
            <span class="legend-item"><i class="legend-dot is-rest"></i>Còn <b data-ref="lgRest">--</b></span>
          </div>
        </div>

        <div class="status-console" role="status" aria-live="polite">
          <div class="console-head">
            <span>// TRẠNG THÁI</span>
            <span class="console-meta" data-ref="scannedMeta">QUÉT: 0</span>
          </div>
          <div class="status-message" data-ref="statusMessage">Sẵn sàng. Mở trang Hồ sơ Instagram rồi bấm Bắt đầu.</div>
          <div class="progress-track" aria-hidden="true">
            <div class="progress-fill" data-ref="progressFill"></div>
          </div>
        </div>

        <div class="actions-row">
          <button type="button" class="btn btn-primary" data-ref="primaryBtn">QUÉT FOLLOWER &amp; BẮT ĐẦU &rarr;</button>
          <button type="button" class="btn btn-secondary" data-ref="secondaryBtn" style="display:none;">QUÉT LẠI</button>
        </div>

        <div class="accordions">
          <div class="accordion-item">
            <button type="button" class="accordion-trigger" data-ref="settingsToggle" aria-expanded="false">
              <span class="accordion-left">
                <span class="accordion-title">01. Tốc độ &amp; bộ lọc</span>
                <span class="accordion-tag" data-ref="settingsSummaryTag">3.2-5.8S</span>
              </span>
              <span class="accordion-sign" data-ref="settingsSign" aria-hidden="true">+</span>
            </button>

            <div class="drawer" data-ref="settingsDrawer" data-open="false">
              <div class="drawer-inner">
                <div class="drawer-body">
                  <div class="preset-grid" data-ref="presetGrid"></div>

                  <div class="custom-grid">
                    <div class="field">
                      <label for="ig-min-delay">Chờ tối thiểu (s)</label>
                      <input id="ig-min-delay" data-ref="minDelayInput" type="number" inputmode="decimal" min="1.2" max="60" step="0.2" />
                    </div>
                    <div class="field">
                      <label for="ig-max-delay">Chờ tối đa (s)</label>
                      <input id="ig-max-delay" data-ref="maxDelayInput" type="number" inputmode="decimal" min="1.2" max="90" step="0.2" />
                    </div>
                    <div class="field">
                      <label for="ig-batch-size">Nghỉ mỗi (người)</label>
                      <input id="ig-batch-size" data-ref="batchSizeInput" type="number" inputmode="numeric" min="0" max="500" step="5" />
                    </div>
                    <div class="field">
                      <label for="ig-batch-cooldown">Thời gian nghỉ (s)</label>
                      <input id="ig-batch-cooldown" data-ref="batchCooldownInput" type="number" inputmode="numeric" min="0" max="600" step="5" />
                    </div>
                    <div class="field is-full">
                      <label for="ig-max-session">Giới hạn phiên (0 = chạy hết danh sách)</label>
                      <input id="ig-max-session" data-ref="maxSessionInput" type="number" inputmode="numeric" min="0" max="5000" step="50" />
                    </div>
                  </div>

                  <label class="switch-row">
                    <span>Giữ lại tất cả người đang theo dõi bạn</span>
                    <input type="checkbox" data-ref="skipMutualsInput" />
                  </label>

                  <label class="switch-row">
                    <span>Hủy luôn mục "Đã yêu cầu" (tài khoản riêng tư)</span>
                    <input type="checkbox" data-ref="includeRequestedInput" />
                  </label>

                  <div class="field">
                    <label for="ig-whitelist">Whitelist giữ lại (@username)</label>
                    <textarea
                      id="ig-whitelist"
                      data-ref="whitelistInput"
                      autocapitalize="none"
                      autocorrect="off"
                      spellcheck="false"
                      placeholder="@ban_than_1, @idol_2"
                    ></textarea>
                  </div>

                  <div class="cache-actions">
                    <button type="button" class="btn btn-secondary" data-ref="scanOnlyBtn">CHỈ QUÉT FOLLOWER</button>
                    <button type="button" class="btn btn-danger-soft" data-ref="clearCacheBtn">XÓA BẢN LƯU</button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="accordion-item">
            <button type="button" class="accordion-trigger" data-ref="logsToggle" aria-expanded="true">
              <span class="accordion-left">
                <span class="accordion-title">02. Nhật ký trực tiếp</span>
                <span class="accordion-tag" data-ref="logCountTag">0 MỤC</span>
              </span>
              <span class="accordion-sign" data-ref="logsSign" aria-hidden="true">-</span>
            </button>

            <div class="drawer" data-ref="logsDrawer" data-open="true">
              <div class="drawer-inner">
                <div class="drawer-body">
                  <div class="log-toolbar">
                    <span class="log-hint">Tối đa 60 thao tác gần nhất</span>
                    <button type="button" class="text-action-btn" data-ref="clearLogsBtn">XÓA LOG</button>
                  </div>
                  <div class="log-list" data-ref="logList">
                    <div class="log-empty">Chưa có thao tác nào trong phiên này.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <footer class="footer-bar">
        <span data-ref="totalStatsText">TỔNG BỎ: 0</span>
        <span class="kbd-group">
          <kbd class="kbd">ALT</kbd>
          <span>+</span>
          <kbd class="kbd">S</kbd>
          <span>CHẠY</span>
          <kbd class="kbd">U</kbd>
          <span>ẨN</span>
        </span>
      </footer>
    </section>
  `;

  shadow.appendChild(dock);
  (doc.body || doc.documentElement).appendChild(host);

  const refs = {};
  shadow.querySelectorAll('[data-ref]').forEach((el) => {
    refs[el.getAttribute('data-ref')] = el;
  });

  const presetButtons = new Map();
  Object.values(SPEED_PRESETS).forEach((preset) => {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.dataset.preset = preset.id;

    const nameSpan = doc.createElement('span');
    nameSpan.className = 'preset-name';
    nameSpan.textContent = preset.label;

    const hintSpan = doc.createElement('span');
    hintSpan.className = 'preset-hint';
    hintSpan.textContent = preset.hint;

    btn.appendChild(nameSpan);
    btn.appendChild(hintSpan);

    btn.addEventListener('click', () => {
      if (preset.id === 'CUSTOM') {
        engine.updateSettings({ preset: 'CUSTOM' });
      } else {
        engine.updateSettings({
          preset: preset.id,
          minDelayMs: preset.minDelayMs,
          maxDelayMs: preset.maxDelayMs,
          batchSize: preset.batchSize,
          batchCooldownMs: preset.batchCooldownMs,
          maxUnfollowsPerSession: preset.maxUnfollowsPerSession
        });
      }
    });

    presetButtons.set(preset.id, btn);
    refs.presetGrid.appendChild(btn);
  });

  let uiMinimized = false;
  let settingsOpen = false;
  let logsOpen = true;
  let currentTheme = 'light';
  let lastSnapshot = engine.getSnapshot();

  function applyTheme(nextTheme, persist = true) {
    currentTheme = nextTheme === 'dark' ? 'dark' : 'light';
    dock.setAttribute('data-theme', currentTheme);
    const isDark = currentTheme === 'dark';
    refs.iconMoon.classList.toggle('is-hidden-icon', isDark);
    refs.iconSun.classList.toggle('is-hidden-icon', !isDark);
    if (persist) {
      settingsStore.saveUiState({ theme: currentTheme });
    }
  }

  function applyMinimized(nextMinimized, persist = true) {
    uiMinimized = Boolean(nextMinimized);
    dock.classList.toggle('is-minimized', uiMinimized);
    if (persist) {
      settingsStore.saveUiState({ minimized: uiMinimized });
    }
  }

  function applySettingsDrawer(nextOpen, persist = true) {
    settingsOpen = Boolean(nextOpen);
    refs.settingsDrawer.setAttribute('data-open', String(settingsOpen));
    refs.settingsToggle.setAttribute('aria-expanded', String(settingsOpen));
    refs.settingsSign.textContent = settingsOpen ? '-' : '+';
    if (persist) {
      settingsStore.saveUiState({ settingsExpanded: settingsOpen });
    }
  }

  function applyLogsDrawer(nextOpen, persist = true) {
    logsOpen = Boolean(nextOpen);
    refs.logsDrawer.setAttribute('data-open', String(logsOpen));
    refs.logsToggle.setAttribute('aria-expanded', String(logsOpen));
    refs.logsSign.textContent = logsOpen ? '-' : '+';
    if (persist) {
      settingsStore.saveUiState({ logsExpanded: logsOpen });
    }
  }

  setupDragBehavior(refs.dragHandle, dock, win);

  refs.themeToggleBtn.addEventListener('click', () => {
    applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
  });
  refs.minimizeBtn.addEventListener('click', () => applyMinimized(true));
  refs.miniBar.addEventListener('click', () => applyMinimized(false));
  refs.settingsToggle.addEventListener('click', () => applySettingsDrawer(!settingsOpen));
  refs.logsToggle.addEventListener('click', () => applyLogsDrawer(!logsOpen));
  refs.clearLogsBtn.addEventListener('click', () => engine.clearLogs());
  refs.scanOnlyBtn.addEventListener('click', () => engine.scanFollowersOnly());
  refs.clearCacheBtn.addEventListener('click', () => engine.clearFollowersCache());

  refs.primaryBtn.addEventListener('click', () => {
    const st = lastSnapshot.status;
    if (
      st === ENGINE_STATUS.SCANNING_FOLLOWERS ||
      st === ENGINE_STATUS.UNFOLLOWING ||
      st === ENGINE_STATUS.COOLDOWN
    ) {
      engine.pause();
    } else if (st === ENGINE_STATUS.PAUSED) {
      engine.resume();
    } else {
      engine.startFullFlow({ forceRescan: false });
    }
  });

  refs.secondaryBtn.addEventListener('click', () => {
    const st = lastSnapshot.status;
    const hasCache = lastSnapshot.followersCache?.matchesCurrentProfile && lastSnapshot.followersCache?.count > 0;

    if (
      st === ENGINE_STATUS.SCANNING_FOLLOWERS ||
      st === ENGINE_STATUS.UNFOLLOWING ||
      st === ENGINE_STATUS.COOLDOWN
    ) {
      engine.stop();
    } else if (st === ENGINE_STATUS.PAUSED && lastSnapshot.activePhase === 'SCAN_FOLLOWERS' && hasCache) {
      // Cho phép người dùng chủ động chuyển sang Pha 2 bằng danh sách tạm đã lưu
      engine.startFullFlow({ useSavedDirectly: true });
    } else if (st === ENGINE_STATUS.PAUSED) {
      engine.resetStats();
    } else if (hasCache) {
      engine.startFullFlow({ forceRescan: true });
    }
  });

  const handleNumericChange = () => {
    const minSec = Math.max(1.2, Number(refs.minDelayInput.value) || 3.2);
    const maxSec = Math.max(minSec, Number(refs.maxDelayInput.value) || minSec + 2.0);
    const batchSize = Math.max(0, Math.floor(Number(refs.batchSizeInput.value) || 0));
    const batchCooldownSec = Math.max(0, Number(refs.batchCooldownInput.value) || 0);
    const maxSession = Math.max(0, Math.floor(Number(refs.maxSessionInput.value) || 0));

    engine.updateSettings({
      preset: 'CUSTOM',
      minDelayMs: Math.round(minSec * 1000),
      maxDelayMs: Math.round(maxSec * 1000),
      batchSize,
      batchCooldownMs: Math.round(batchCooldownSec * 1000),
      maxUnfollowsPerSession: maxSession
    });
  };

  [
    refs.minDelayInput,
    refs.maxDelayInput,
    refs.batchSizeInput,
    refs.batchCooldownInput,
    refs.maxSessionInput
  ].forEach((inputEl) => {
    inputEl.addEventListener('change', handleNumericChange);
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        inputEl.blur();
      }
    });
  });

  refs.whitelistInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      refs.whitelistInput.blur();
    }
  });

  refs.skipMutualsInput.addEventListener('change', () => {
    engine.updateSettings({ skipMutuals: refs.skipMutualsInput.checked });
  });

  refs.includeRequestedInput.addEventListener('change', () => {
    engine.updateSettings({ includeRequested: refs.includeRequestedInput.checked });
  });

  refs.whitelistInput.addEventListener('change', () => {
    engine.updateSettings({ whitelistRaw: refs.whitelistInput.value });
  });

  // Phím tắt Alt+S (Chạy/Tạm dừng) và Alt+U (Ẩn/Hiện)
  win.addEventListener('keydown', (event) => {
    if (!event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      refs.primaryBtn.click();
    } else if (key === 'u') {
      event.preventDefault();
      if (dock.classList.contains('is-hidden')) {
        dock.classList.remove('is-hidden');
        applyMinimized(false);
      } else {
        applyMinimized(!uiMinimized);
      }
    }
  });

  if (typeof globalThis !== 'undefined' && globalThis.chrome?.storage?.onChanged) {
    globalThis.chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') {
        return;
      }
      const nextUi = changes?.[STORAGE_KEYS.UI_STATE]?.newValue;
      if (nextUi?.theme && nextUi.theme !== currentTheme) {
        applyTheme(nextUi.theme, false);
      }
    });
  }

  function render(snapshot) {
    lastSnapshot = snapshot;
    const {
      status,
      activePhase,
      statusMessage,
      followersCache,
      stats,
      totalStats,
      settings,
      countdownMs,
      countdownTotalMs,
      logs
    } = snapshot;

    refs.statusBadge.setAttribute('data-state', status);
    refs.statusLabel.textContent = STATUS_BADGES[status] || status;
    refs.miniDot.setAttribute('data-state', status);

    const hasValidCache = Boolean(followersCache?.matchesCurrentProfile && followersCache?.count > 0);
    const displayFollowers = status === ENGINE_STATUS.SCANNING_FOLLOWERS
      ? stats.followersScanned
      : (hasValidCache ? followersCache.count : stats.followersScanned);

    refs.statFollowers.textContent = displayFollowers.toLocaleString('en-US');
    refs.statUnfollowed.textContent = String(stats.unfollowed);
    refs.statMutuals.textContent = String(stats.skippedMutuals);
    refs.statusMessage.textContent = statusMessage;

    if (status === ENGINE_STATUS.SCANNING_FOLLOWERS) {
      refs.cachePill.textContent = 'ĐANG QUÉT';
      refs.cachePill.className = 'bento-pill is-blue';
    } else if (hasValidCache) {
      refs.cachePill.textContent = 'ĐÃ LƯU';
      refs.cachePill.className = 'bento-pill is-green';
    } else {
      refs.cachePill.textContent = 'CHƯA LƯU';
      refs.cachePill.className = 'bento-pill is-muted';
    }

    const limitNum = settings.maxUnfollowsPerSession;
    refs.statLimitSub.textContent = limitNum > 0 ? `/ ${limitNum}` : '/ HẾT';

    // Cập nhật 2 bước Pipeline
    const step1State = status === ENGINE_STATUS.SCANNING_FOLLOWERS
      ? 'active'
      : hasValidCache
        ? 'done'
        : 'idle';
    const step2State = status === ENGINE_STATUS.UNFOLLOWING || status === ENGINE_STATUS.COOLDOWN
      ? 'active'
      : status === ENGINE_STATUS.COMPLETED && stats.unfollowed > 0
        ? 'done'
        : 'idle';

    refs.step1Card.setAttribute('data-state', step1State);
    refs.step2Card.setAttribute('data-state', step2State);
    const followerGoal = stats.followersExpected > 0 ? `/${stats.followersExpected.toLocaleString('en-US')}` : '';
    refs.step1Label.textContent = `Người theo dõi: ${displayFollowers.toLocaleString('en-US')}${followerGoal}`;
    refs.step2Label.textContent = `Bỏ: ${stats.unfollowed} · Giữ: ${stats.skippedMutuals}`;

    refs.targetMeta.textContent = stats.followingExpected > 0
      ? `FOLLOWING: ${stats.followingExpected.toLocaleString('en-US')}`
      : '2-STEP SAFE';

    const etaText = estimateRemainingText(snapshot);
    const scannedPart = stats.followingExpected > 0
      ? `QUÉT: ${stats.scannedFollowing}/${stats.followingExpected}`
      : `QUÉT: ${stats.scannedFollowing}`;
    refs.scannedMeta.textContent = etaText ? `${scannedPart} · ETA ${etaText}` : scannedPart;

    refs.totalStatsText.textContent = `TỔNG BỎ: ${totalStats.totalUnfollowed.toLocaleString('en-US')}`;

    // Cập nhật thanh phân bổ phiên xếp chồng (không transition)
    const skipped = (stats.skippedWhitelist || 0) + (stats.skippedAlready || 0);
    const rest = stats.followingExpected > 0
      ? Math.max(0, stats.followingExpected - stats.scannedFollowing)
      : 0;
    const segTotal = stats.unfollowed + stats.skippedMutuals + skipped + rest;
    const grow = (n) => (segTotal > 0 ? String(n) : '0');
    refs.segUnfollowed.style.flexGrow = grow(stats.unfollowed);
    refs.segMutual.style.flexGrow = grow(stats.skippedMutuals);
    refs.segSkipped.style.flexGrow = grow(skipped);
    refs.segRest.style.flexGrow = segTotal > 0 ? String(rest) : '1';
    refs.lgUnfollowed.textContent = String(stats.unfollowed);
    refs.lgMutual.textContent = String(stats.skippedMutuals);
    refs.lgSkipped.textContent = String(skipped);
    refs.lgRest.textContent = stats.followingExpected > 0 ? String(rest) : '--';

    const elapsedMin = stats.startedAt ? (Date.now() - stats.startedAt) / 60000 : 0;
    refs.rateMeta.textContent = elapsedMin > 0.25 && stats.unfollowed > 0
      ? `${(stats.unfollowed / elapsedMin).toFixed(1)} /PHÚT`
      : '-- /PHÚT';

    const minS = Number((settings.minDelayMs / 1000).toFixed(1));
    const maxS = Number((settings.maxDelayMs / 1000).toFixed(1));
    refs.settingsSummaryTag.textContent = `${minS}-${maxS}S`;

    const countdownText = countdownMs > 0 ? ` · ${(countdownMs / 1000).toFixed(1)}s` : '';
    refs.miniText.textContent = status === ENGINE_STATUS.SCANNING_FOLLOWERS
      ? `instagram://scan · ${displayFollowers.toLocaleString('en-US')} follower`
      : `instagram://unfollow · BỎ ${stats.unfollowed} · GIỮ ${stats.skippedMutuals}${countdownText}`;

    const ratio = countdownTotalMs > 0
      ? Math.max(0, Math.min(1, (countdownTotalMs - countdownMs) / countdownTotalMs))
      : 0;
    refs.progressFill.style.setProperty('--progress', ratio.toFixed(4));
    refs.progressFill.classList.toggle('is-cooldown', status === ENGINE_STATUS.COOLDOWN);

    // Cập nhật cụm nút hành động theo ngữ cảnh 2 Pha
    const isRunning =
      status === ENGINE_STATUS.SCANNING_FOLLOWERS ||
      status === ENGINE_STATUS.UNFOLLOWING ||
      status === ENGINE_STATUS.COOLDOWN;

    if (isRunning) {
      refs.primaryBtn.textContent = 'TẠM DỪNG';
      refs.primaryBtn.className = 'btn btn-secondary is-flex';
      refs.secondaryBtn.style.display = 'inline-flex';
      refs.secondaryBtn.className = 'btn btn-danger-soft';
      refs.secondaryBtn.textContent = 'DỪNG HẲN';
    } else if (status === ENGINE_STATUS.PAUSED) {
      refs.primaryBtn.textContent = 'TIẾP TỤC ->';
      refs.primaryBtn.className = 'btn btn-primary';
      refs.secondaryBtn.style.display = 'inline-flex';
      if (activePhase === 'SCAN_FOLLOWERS' && hasValidCache) {
        refs.secondaryBtn.className = 'btn btn-secondary';
        refs.secondaryBtn.textContent = 'DÙNG BẢN LƯU';
      } else {
        refs.secondaryBtn.className = 'btn btn-danger-soft';
        refs.secondaryBtn.textContent = 'ĐẶT LẠI';
      }
    } else if (hasValidCache) {
      refs.primaryBtn.textContent = `BỎ THEO DÕI (GIỮ ${followersCache.count.toLocaleString('en-US')}) ->`;
      refs.primaryBtn.className = 'btn btn-primary';
      refs.secondaryBtn.style.display = 'inline-flex';
      refs.secondaryBtn.className = 'btn btn-secondary';
      refs.secondaryBtn.textContent = 'QUÉT LẠI';
    } else {
      refs.primaryBtn.textContent = 'QUÉT FOLLOWER & BẮT ĐẦU ->';
      refs.primaryBtn.className = 'btn btn-primary';
      refs.secondaryBtn.style.display = 'none';
    }

    presetButtons.forEach((btn, id) => {
      btn.classList.toggle('is-selected', settings.preset === id);
    });

    const activeEl = shadow.activeElement;
    if (activeEl !== refs.minDelayInput) {
      refs.minDelayInput.value = String(minS);
    }
    if (activeEl !== refs.maxDelayInput) {
      refs.maxDelayInput.value = String(maxS);
    }
    if (activeEl !== refs.batchSizeInput) {
      refs.batchSizeInput.value = String(settings.batchSize);
    }
    if (activeEl !== refs.batchCooldownInput) {
      refs.batchCooldownInput.value = String(Math.round(settings.batchCooldownMs / 1000));
    }
    if (activeEl !== refs.maxSessionInput) {
      refs.maxSessionInput.value = String(settings.maxUnfollowsPerSession);
    }
    if (activeEl !== refs.whitelistInput) {
      refs.whitelistInput.value = settings.whitelistRaw || '';
    }
    refs.skipMutualsInput.checked = settings.skipMutuals !== false;
    refs.includeRequestedInput.checked = Boolean(settings.includeRequested);

    const logCount = logs ? logs.length : 0;
    refs.logCountTag.textContent = `${logCount} MỤC`;
    refs.clearLogsBtn.disabled = logCount === 0;

    refs.logList.textContent = '';
    if (!logs || logs.length === 0) {
      const empty = doc.createElement('div');
      empty.className = 'log-empty';
      empty.textContent = 'Chưa có thao tác nào trong phiên này.';
      refs.logList.appendChild(empty);
    } else {
      const fragment = doc.createDocumentFragment();
      for (const entry of logs) {
        const item = doc.createElement('div');
        item.className = 'log-item';
        const type = entry.type || 'info';
        item.setAttribute('data-type', type);

        const timeEl = doc.createElement('span');
        timeEl.className = 'log-time';
        timeEl.textContent = entry.time;

        const chipEl = doc.createElement('span');
        chipEl.className = 'log-chip';
        chipEl.textContent = LOG_CHIP_LABELS[type] || 'TIN';

        const msgEl = doc.createElement('span');
        msgEl.className = 'log-msg';
        msgEl.textContent = entry.text;

        item.appendChild(timeEl);
        item.appendChild(chipEl);
        item.appendChild(msgEl);
        fragment.appendChild(item);
      }
      refs.logList.appendChild(fragment);
    }
  }

  settingsStore.getUiState().then((uiState) => {
    applyTheme(uiState.theme, false);
    applyMinimized(uiState.minimized, false);
    applySettingsDrawer(uiState.settingsExpanded, false);
    applyLogsDrawer(uiState.logsExpanded, false);
  });

  return {
    render,
    show() {
      dock.classList.remove('is-hidden');
      applyMinimized(false);
    },
    minimize() {
      applyMinimized(true);
    },
    destroy() {
      host.remove();
    }
  };
}

function setupDragBehavior(handleEl, dockEl, win) {
  let dragging = false;
  let hasCustomPosition = false;
  let startX = 0;
  let startY = 0;
  let originLeft = 0;
  let originTop = 0;

  function resetToDefaultCorner() {
    hasCustomPosition = false;
    dockEl.style.left = '';
    dockEl.style.top = '';
    dockEl.style.right = '';
    dockEl.style.bottom = '';
  }

  function clampIntoViewport() {
    if (!hasCustomPosition) {
      return;
    }
    if (win.innerWidth <= MOBILE_BREAKPOINT_PX) {
      resetToDefaultCorner();
      return;
    }
    const rect = dockEl.getBoundingClientRect();
    const maxLeft = Math.max(8, win.innerWidth - rect.width - 8);
    const maxTop = Math.max(8, win.innerHeight - Math.min(rect.height, 80) - 8);
    dockEl.style.left = `${Math.min(maxLeft, Math.max(8, rect.left))}px`;
    dockEl.style.top = `${Math.min(maxTop, Math.max(8, rect.top))}px`;
  }

  handleEl.addEventListener('dblclick', (event) => {
    if (event.target.closest('button')) {
      return;
    }
    resetToDefaultCorner();
  });

  handleEl.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button') || win.innerWidth <= MOBILE_BREAKPOINT_PX) {
      return;
    }
    dragging = true;
    hasCustomPosition = true;
    const rect = dockEl.getBoundingClientRect();
    startX = event.clientX;
    startY = event.clientY;
    originLeft = rect.left;
    originTop = rect.top;

    dockEl.style.right = 'auto';
    dockEl.style.bottom = 'auto';
    dockEl.style.left = `${originLeft}px`;
    dockEl.style.top = `${originTop}px`;
    handleEl.setPointerCapture?.(event.pointerId);
  });

  handleEl.addEventListener('pointermove', (event) => {
    if (!dragging) {
      return;
    }
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    const maxLeft = Math.max(8, win.innerWidth - dockEl.offsetWidth - 8);
    const maxTop = Math.max(8, win.innerHeight - 64);
    dockEl.style.left = `${Math.min(maxLeft, Math.max(8, originLeft + dx))}px`;
    dockEl.style.top = `${Math.min(maxTop, Math.max(8, originTop + dy))}px`;
  });

  const endDrag = () => {
    dragging = false;
  };
  handleEl.addEventListener('pointerup', endDrag);
  handleEl.addEventListener('pointercancel', endDrag);
  win.addEventListener('resize', clampIntoViewport, { passive: true });
}
