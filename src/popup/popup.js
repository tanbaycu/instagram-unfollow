import { ENGINE_STATUS, SPEED_PRESETS } from '../constants/config.js';
import { createSettingsStore } from '../core/storage.js';

const STATUS_BADGES = {
  [ENGINE_STATUS.IDLE]: 'READY',
  [ENGINE_STATUS.SCANNING_FOLLOWERS]: 'SCANNING',
  [ENGINE_STATUS.UNFOLLOWING]: 'ACTIVE',
  [ENGINE_STATUS.COOLDOWN]: 'COOLING',
  [ENGINE_STATUS.PAUSED]: 'PAUSED',
  [ENGINE_STATUS.COMPLETED]: 'DONE',
  [ENGINE_STATUS.ERROR]: 'ALERT'
};

/**
 * Điều khiển nhanh Extension Popup cho Instagram Safe Unfollow,
 * đồng bộ theme Sáng/Tối và tiến độ 2 pha với tab Instagram đang mở.
 */
async function initPopup() {
  const settingsStore = createSettingsStore();
  const statusBadge = document.getElementById('statusBadge');
  const statusBadgeText = document.getElementById('statusBadgeText');
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const themeColorMeta = document.getElementById('themeColorMeta');
  const iconMoon = document.getElementById('iconMoon');
  const iconSun = document.getElementById('iconSun');
  const igActiveSection = document.getElementById('igActiveSection');
  const notOnIgSection = document.getElementById('notOnIgSection');
  const statFollowers = document.getElementById('statFollowers');
  const statUnfollowed = document.getElementById('statUnfollowed');
  const statMutuals = document.getElementById('statMutuals');
  const statusMessage = document.getElementById('statusMessage');
  const toggleRunBtn = document.getElementById('toggleRunBtn');
  const showPanelBtn = document.getElementById('showPanelBtn');
  const openIgBtn = document.getElementById('openIgBtn');
  const presetSummary = document.getElementById('presetSummary');

  const [savedSettings, savedFollowers, savedUi] = await Promise.all([
    settingsStore.getSettings(),
    settingsStore.getFollowersSnapshot(),
    settingsStore.getUiState()
  ]);

  let currentTheme = savedUi.theme;

  function applyTheme(theme, persist = true) {
    currentTheme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', currentTheme);
    const isDark = currentTheme === 'dark';
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isDark ? '#111110' : '#f7f6f3');
    }
    iconMoon.classList.toggle('is-hidden', isDark);
    iconSun.classList.toggle('is-hidden', !isDark);
    if (persist) {
      settingsStore.saveUiState({ theme: currentTheme });
    }
  }

  applyTheme(currentTheme, false);
  themeToggleBtn.addEventListener('click', () => {
    applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
  });

  const presetInfo = SPEED_PRESETS[savedSettings.preset] || SPEED_PRESETS.BALANCED;
  presetSummary.textContent = presetInfo.label.toUpperCase();
  statFollowers.textContent = savedFollowers.usernames.length.toLocaleString('en-US');

  openIgBtn.addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://www.instagram.com/' });
  });

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const isIgTab = Boolean(activeTab?.id && /^https?:\/\/([^/]+\.)?instagram\.com\//i.test(activeTab.url || ''));

  if (!isIgTab) {
    notOnIgSection.hidden = false;
    igActiveSection.hidden = true;
    statusBadge.setAttribute('data-state', 'IDLE');
    statusBadgeText.textContent = 'OFFLINE';
    return;
  }

  igActiveSection.hidden = false;
  notOnIgSection.hidden = true;

  let currentSnapshot = null;

  function renderSnapshot(snapshot) {
    if (!snapshot) {
      return;
    }
    currentSnapshot = snapshot;
    const status = snapshot.status || ENGINE_STATUS.IDLE;
    statusBadge.setAttribute('data-state', status);
    statusBadgeText.textContent = STATUS_BADGES[status] || status;

    const cachedCount = snapshot.followersCache?.count || snapshot.stats?.followersScanned || 0;
    statFollowers.textContent = cachedCount.toLocaleString('en-US');
    statUnfollowed.textContent = String(snapshot.stats?.unfollowed ?? 0);
    statMutuals.textContent = String(snapshot.stats?.skippedMutuals ?? 0);
    statusMessage.textContent = snapshot.statusMessage || 'Sẵn sàng.';

    const isRunning =
      status === ENGINE_STATUS.SCANNING_FOLLOWERS ||
      status === ENGINE_STATUS.UNFOLLOWING ||
      status === ENGINE_STATUS.COOLDOWN;

    if (isRunning) {
      toggleRunBtn.textContent = 'TẠM DỪNG';
    } else if (status === ENGINE_STATUS.PAUSED) {
      toggleRunBtn.textContent = 'TIẾP TỤC ->';
    } else if (snapshot.followersCache?.matchesCurrentProfile && cachedCount > 0) {
      toggleRunBtn.textContent = `BỎ THEO DÕI (GIỮ ${cachedCount.toLocaleString('en-US')}) ->`;
    } else {
      toggleRunBtn.textContent = 'QUÉT FOLLOWER & BẮT ĐẦU ->';
    }
  }

  async function sendToTab(type) {
    try {
      const response = await chrome.tabs.sendMessage(activeTab.id, { type });
      if (response?.ok && response.snapshot) {
        renderSnapshot(response.snapshot);
        return true;
      }
    } catch {
      statusMessage.textContent = 'Tab Instagram mở trước khi cài tiện ích. Hãy bấm F5 tải lại trang một lần.';
      toggleRunBtn.disabled = true;
      showPanelBtn.disabled = true;
    }
    return false;
  }

  await sendToTab('IG_UNFOLLOW_GET_STATE');

  toggleRunBtn.addEventListener('click', () => {
    const status = currentSnapshot?.status;
    const isRunning =
      status === ENGINE_STATUS.SCANNING_FOLLOWERS ||
      status === ENGINE_STATUS.UNFOLLOWING ||
      status === ENGINE_STATUS.COOLDOWN;
    sendToTab(isRunning ? 'IG_UNFOLLOW_PAUSE' : 'IG_UNFOLLOW_START');
  });

  showPanelBtn.addEventListener('click', async () => {
    const ok = await sendToTab('IG_UNFOLLOW_SHOW_PANEL');
    if (ok) {
      window.close();
    }
  });
}

initPopup();
