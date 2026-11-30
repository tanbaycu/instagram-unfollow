import assert from 'node:assert/strict';
import test from 'node:test';
import { ENGINE_STATUS } from '../src/constants/config.js';
import { createSettingsStore } from '../src/core/storage.js';
import { createInstagramUnfollowEngine } from '../src/core/unfollow-engine.js';

function createMockInstagramDom({
  ownerUsername = 'tanbaycu',
  followersCount = 4,
  followingCount = 5,
  followerPages = [],
  followingPages = [],
  blockAtUnfollowIndex = -1,
  failAllUnfollows = false
} = {}) {
  let openModalKind = null;
  let followerPageIdx = 0;
  let followingPageIdx = 0;
  let renderedFollowers = [];
  let renderedFollowing = [];
  let openFollowersCalls = 0;
  let openFollowingCalls = 0;
  let closeModalCalls = 0;
  let unfollowCalls = 0;
  const unfollowedUsernames = [];

  const modalToken = { id: 'ig-modal' };
  const scrollToken = { id: 'ig-scroll' };

  return {
    get stats() {
      return { openFollowersCalls, openFollowingCalls, closeModalCalls, unfollowCalls, unfollowedUsernames };
    },
    getProfileContext() {
      return { ownerUsername, followersCount, followingCount };
    },
    hasSecurityOrActionBlock() {
      if (blockAtUnfollowIndex >= 0 && unfollowCalls >= blockAtUnfollowIndex) {
        return { blocked: true, isCaptcha: false, reason: 'Instagram báo Hãy thử lại sau.' };
      }
      return { blocked: false, isCaptcha: false, reason: '' };
    },
    findListModal() {
      return openModalKind ? { modalEl: modalToken, kind: openModalKind } : null;
    },
    openFollowersModal() {
      openFollowersCalls += 1;
      openModalKind = 'followers';
      followerPageIdx = 0;
      renderedFollowers = [...(followerPages[0] || [])];
      return true;
    },
    openFollowingModal() {
      openFollowingCalls += 1;
      openModalKind = 'following';
      followingPageIdx = 0;
      renderedFollowing = [...(followingPages[0] || [])];
      return true;
    },
    closeListModal() {
      closeModalCalls += 1;
      openModalKind = null;
      return true;
    },
    hasLoadingSpinner() {
      return false;
    },
    findSuggestedBoundaryElement() {
      return null;
    },
    findScrollContainer() {
      return scrollToken;
    },
    getModalUserRows(_modal, { requireFollowButton = false } = {}) {
      if (openModalKind === 'followers' && !requireFollowButton) {
        return renderedFollowers;
      }
      if (openModalKind === 'following') {
        return renderedFollowing;
      }
      return [];
    },
    scrollRowIntoView() {},
    scrollModalDown() {
      if (openModalKind === 'followers' && followerPageIdx + 1 < followerPages.length) {
        followerPageIdx += 1;
        renderedFollowers = [...renderedFollowers, ...followerPages[followerPageIdx]];
      } else if (openModalKind === 'following' && followingPageIdx + 1 < followingPages.length) {
        followingPageIdx += 1;
        renderedFollowing = [...renderedFollowing, ...followingPages[followingPageIdx]];
      }
      return true;
    },
    async performTwoStepUnfollow(row) {
      unfollowCalls += 1;
      if (failAllUnfollows) {
        return false;
      }
      row.buttonText = 'Theo dõi';
      unfollowedUsernames.push(row.username);
      return true;
    },
    decorateRow() {},
    clearActiveDecorations() {}
  };
}

function makeFollowerRow(username) {
  return { rowEl: { username }, buttonEl: null, buttonText: 'Xóa', username, displayName: username };
}

function makeFollowingRow(username, buttonText = 'Đang theo dõi') {
  return { rowEl: { username }, buttonEl: { username }, buttonText, username, displayName: username };
}

const FAST_TIMING = {
  PRE_CLICK_MIN_MS: 5,
  PRE_CLICK_MAX_MS: 8,
  CONFIRM_BEAT_MIN_MS: 5,
  CONFIRM_BEAT_MAX_MS: 8,
  MUTUAL_SCAN_MIN_MS: 5,
  MUTUAL_SCAN_MAX_MS: 8,
  FOLLOWER_SCROLL_MIN_MS: 10,
  FOLLOWER_SCROLL_MAX_MS: 15,
  FOLLOWER_EMPTY_SCROLL_RETRIES: 2,
  FOLLOWING_SCROLL_SETTLE_MS: 15,
  FOLLOWING_EMPTY_SCROLL_RETRIES: 2,
  MODAL_OPEN_TIMEOUT_MS: 200,
  MODAL_CLOSE_TIMEOUT_MS: 200,
  MODAL_POLL_INTERVAL_MS: 10,
  RATE_LIMIT_BACKOFF_MS: 20,
  MAX_RATE_LIMIT_WAVES: 0
};

test('End-to-end 2 Pha: quét đủ Người theo dõi -> lưu -> đóng modal -> mở Đang theo dõi -> giữ người có follow lại -> bỏ theo dõi phần còn lại', async () => {
  const dom = createMockInstagramDom({
    followersCount: 3,
    followingCount: 5,
    followerPages: [
      [makeFollowerRow('paorthy'), makeFollowerRow('vtrong68')],
      [makeFollowerRow('lyih_su')]
    ],
    followingPages: [
      [
        makeFollowingRow('neyudo_kir'),
        makeFollowingRow('paorthy'),
        makeFollowingRow('hangxmy')
      ],
      [
        makeFollowingRow('vtrong68'),
        makeFollowingRow('idol_giu_lai')
      ]
    ]
  });

  const store = createSettingsStore();
  await store.saveSettings({
    preset: 'CUSTOM',
    minDelayMs: 1200,
    maxDelayMs: 1200,
    batchSize: 0,
    batchCooldownMs: 0,
    maxUnfollowsPerSession: 0,
    whitelistRaw: '@idol_giu_lai'
  });

  const seenStatuses = new Set();
  const engine = createInstagramUnfollowEngine({
    dom,
    settingsStore: store,
    timing: FAST_TIMING,
    onStateChange: (s) => seenStatuses.add(s.status)
  });

  await engine.startFullFlow();
  const snap = engine.getSnapshot();

  assert.equal(snap.status, ENGINE_STATUS.COMPLETED);
  assert.equal(seenStatuses.has(ENGINE_STATUS.SCANNING_FOLLOWERS), true);
  assert.equal(seenStatuses.has(ENGINE_STATUS.UNFOLLOWING), true);
  assert.equal(dom.stats.openFollowersCalls, 1);
  assert.equal(dom.stats.closeModalCalls, 1);
  assert.equal(dom.stats.openFollowingCalls, 1);
  assert.equal(snap.followersCache.count, 3);
  assert.deepEqual(dom.stats.unfollowedUsernames, ['neyudo_kir', 'hangxmy']);
  assert.equal(snap.stats.unfollowed, 2);
  assert.equal(snap.stats.skippedMutuals, 2);
  assert.equal(snap.stats.skippedWhitelist, 1);
});

test('tái sử dụng cache Người theo dõi đã lưu: chạy thẳng Pha 2 không cần mở lại modal Người theo dõi', async () => {
  const store = createSettingsStore();
  await store.saveFollowersSnapshot({
    ownerUsername: 'tanbaycu',
    usernames: ['paorthy', 'vtrong68'],
    expectedTotal: 2
  });
  await store.saveSettings({
    preset: 'CUSTOM',
    minDelayMs: 1200,
    maxDelayMs: 1200,
    batchSize: 0,
    batchCooldownMs: 0,
    maxUnfollowsPerSession: 0
  });

  const dom = createMockInstagramDom({
    followersCount: 2,
    followingCount: 2,
    followingPages: [[makeFollowingRow('paorthy'), makeFollowingRow('neyudo_kir')]]
  });

  const engine = createInstagramUnfollowEngine({ dom, settingsStore: store, timing: FAST_TIMING });
  await engine.startFullFlow();
  const snap = engine.getSnapshot();

  assert.equal(snap.status, ENGINE_STATUS.COMPLETED);
  assert.equal(dom.stats.openFollowersCalls, 0);
  assert.equal(dom.stats.openFollowingCalls, 1);
  assert.deepEqual(dom.stats.unfollowedUsernames, ['neyudo_kir']);
  assert.equal(snap.stats.skippedMutuals, 1);
});

test('cổng bảo vệ độ đầy đủ Pha 1: tự động PAUSED nếu quét thiếu quá nhiều (<92%) thay vì mạo hiểm bỏ theo dõi nhầm', async () => {
  const dom = createMockInstagramDom({
    followersCount: 100,
    followingCount: 50,
    followerPages: [[makeFollowerRow('f1'), makeFollowerRow('f2'), makeFollowerRow('f3')]],
    followingPages: [[makeFollowingRow('f1'), makeFollowingRow('f50')]]
  });

  const engine = createInstagramUnfollowEngine({
    dom,
    settingsStore: createSettingsStore(),
    timing: FAST_TIMING
  });

  await engine.startFullFlow();
  const snap = engine.getSnapshot();

  assert.equal(snap.status, ENGINE_STATUS.PAUSED);
  assert.equal(dom.stats.openFollowingCalls, 0);
  assert.equal(dom.stats.unfollowCalls, 0);
  assert.equal(snap.followersCache.count, 3);
  assert.match(snap.statusMessage, /dưới 92%|Mới quét được/i);
});

test('tự động PAUSED ngay lập tức khi Instagram báo "Hãy thử lại sau"', async () => {
  const store = createSettingsStore();
  await store.saveFollowersSnapshot({ ownerUsername: 'tanbaycu', usernames: ['f1'], expectedTotal: 1 });

  const dom = createMockInstagramDom({
    followersCount: 1,
    followingCount: 3,
    blockAtUnfollowIndex: 1,
    followingPages: [[makeFollowingRow('u1'), makeFollowingRow('u2')]]
  });

  const engine = createInstagramUnfollowEngine({ dom, settingsStore: store, timing: FAST_TIMING });
  await engine.startFullFlow();
  const snap = engine.getSnapshot();

  assert.equal(snap.status, ENGINE_STATUS.PAUSED);
  assert.match(snap.statusMessage, /Hãy thử lại sau/i);
  assert.deepEqual(dom.stats.unfollowedUsernames, ['u1']);
});
