import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTION_DECISION } from '../src/constants/config.js';
import {
  classifyFollowingCandidate,
  normalizeUsername,
  parseWhitelist
} from '../src/core/classifier.js';

test('bỏ qua tài khoản có nằm trong tập Người theo dõi đã quét (SKIP_MUTUAL)', () => {
  const followersSet = new Set(['hangxmy', 'paorthy', 'vtrong68']);
  const result = classifyFollowingCandidate(
    { username: 'hangxmy', displayName: 'Hang Bui', buttonText: 'Đang theo dõi' },
    { followersSet, skipMutuals: true }
  );
  assert.equal(result.action, ACTION_DECISION.SKIP_MUTUAL);
});

test('chọn UNFOLLOW cho tài khoản Đang theo dõi nhưng KHÔNG theo dõi lại mình', () => {
  const followersSet = new Set(['paorthy', 'vtrong68']);
  const result = classifyFollowingCandidate(
    { username: 'neyudo_kir', displayName: '...♡', buttonText: 'Đang theo dõi' },
    { followersSet, skipMutuals: true }
  );
  assert.equal(result.action, ACTION_DECISION.UNFOLLOW);
  assert.equal(result.user.username, 'neyudo_kir');
});

test('giữ lại tài khoản nằm trong Whitelist (không phân biệt @ hay chữ hoa/thường)', () => {
  const whitelistRaw = '@HQ.Quann_, ngt_btram_';
  const whitelistSet = parseWhitelist(whitelistRaw);
  assert.equal(whitelistSet.has('hq.quann_'), true);

  const result = classifyFollowingCandidate(
    { username: 'hq.quann_', displayName: 'Quân Hoàng', buttonText: 'Đang theo dõi' },
    { followersSet: new Set(), whitelistRaw }
  );
  assert.equal(result.action, ACTION_DECISION.SKIP_WHITELIST);
});

test('bỏ qua an toàn nút "Theo dõi", nút "Xóa" và xử lý đúng "Đã yêu cầu"', () => {
  assert.equal(
    classifyFollowingCandidate({ username: 'a', buttonText: 'Theo dõi' }, { followersSet: new Set() }).action,
    ACTION_DECISION.SKIP_NOT_FOLLOWING
  );

  // Không bao giờ bấm nhầm nút "Xóa" của modal Người theo dõi
  assert.equal(
    classifyFollowingCandidate({ username: 'a', buttonText: 'Xóa' }, { followersSet: new Set() }).action,
    ACTION_DECISION.SKIP_UNKNOWN
  );

  // Mặc định bỏ qua "Đã yêu cầu", chỉ hủy khi bật includeRequested
  assert.equal(
    classifyFollowingCandidate({ username: 'priv_u', buttonText: 'Đã yêu cầu' }, { includeRequested: false }).action,
    ACTION_DECISION.SKIP_UNKNOWN
  );
  assert.equal(
    classifyFollowingCandidate({ username: 'priv_u', buttonText: 'Đã yêu cầu' }, { includeRequested: true }).action,
    ACTION_DECISION.UNFOLLOW
  );

  assert.equal(normalizeUsername('/@HangXMy/'), 'hangxmy');
});
