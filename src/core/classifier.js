import {
  ACTION_DECISION,
  FOLLOWING_BUTTON_LABELS,
  NOT_FOLLOWING_BUTTON_LABELS,
  REQUESTED_BUTTON_LABELS
} from '../constants/config.js';

/**
 * Chuẩn hóa chuỗi văn bản (gộp khoảng trắng, chữ thường).
 */
export function normalizeText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Chuẩn hóa username Instagram: bỏ dấu @, bỏ dấu / hai đầu và chuyển chữ thường.
 */
export function normalizeUsername(value) {
  return normalizeText(value).replace(/^[@/]+|\/+$/g, '');
}

/**
 * Phân tích danh sách Whitelist thành Set để tra cứu O(1).
 */
export function parseWhitelist(raw) {
  if (!raw || typeof raw !== 'string') {
    return new Set();
  }
  const entries = raw
    .split(/[\n,;\s]+/)
    .map((item) => normalizeUsername(item))
    .filter(Boolean);

  return new Set(entries);
}

/**
 * Phân loại một tài khoản trong modal "Đang theo dõi" trên Instagram.
 *
 * Thứ tự kiểm tra an toàn (Fail-safe):
 * 1. Bỏ qua ngay nếu nút đã chuyển sang "Theo dõi" / "Follow".
 * 2. Chỉ chấp nhận nút khớp chính xác "Đang theo dõi" / "Following" (hoặc "Đã yêu cầu"
 *    nếu người dùng chủ động bật tùy chọn hủy yêu cầu chờ duyệt). Điều này đảm bảo không
 *    bao giờ bấm nhầm nút "Xóa" nếu người dùng đang ở nhầm tab Người theo dõi.
 * 3. Đối chiếu username với tập Người theo dõi đã lưu (followersSet): nếu khớp -> SKIP_MUTUAL.
 * 4. Đối chiếu Whitelist -> SKIP_WHITELIST.
 * 5. Chỉ khi vượt qua mọi lớp kiểm tra mới trả về UNFOLLOW.
 */
export function classifyFollowingCandidate(candidate, options = {}) {
  const username = normalizeUsername(candidate?.username);
  const displayName = String(candidate?.displayName ?? '').trim();
  const buttonText = normalizeText(candidate?.buttonText);

  const skipMutuals = options.skipMutuals !== false;
  const includeRequested = Boolean(options.includeRequested);
  const followersSet = options.followersSet instanceof Set
    ? options.followersSet
    : new Set((options.followersList || []).map(normalizeUsername).filter(Boolean));
  const whitelistSet = options.whitelistSet instanceof Set
    ? options.whitelistSet
    : parseWhitelist(options.whitelistRaw);

  const user = { username, displayName };

  // 1. Đã hủy theo dõi trước đó hoặc là tài khoản chưa theo dõi
  if (NOT_FOLLOWING_BUTTON_LABELS.includes(buttonText)) {
    return {
      action: ACTION_DECISION.SKIP_NOT_FOLLOWING,
      reason: 'Chưa theo dõi hoặc đã bỏ theo dõi trước đó',
      user
    };
  }

  // 2. Xác nhận nút thực sự là "Đang theo dõi" (hoặc "Đã yêu cầu" nếu được bật)
  const isFollowingBtn = FOLLOWING_BUTTON_LABELS.includes(buttonText);
  const isRequestedBtn = includeRequested && REQUESTED_BUTTON_LABELS.includes(buttonText);

  if (!isFollowingBtn && !isRequestedBtn) {
    return {
      action: ACTION_DECISION.SKIP_UNKNOWN,
      reason: `Bỏ qua nút không thuộc mục tiêu ("${candidate?.buttonText ?? ''}")`,
      user
    };
  }

  if (!username) {
    return {
      action: ACTION_DECISION.SKIP_UNKNOWN,
      reason: 'Không xác định được @username của tài khoản',
      user
    };
  }

  // 3. Đối chiếu danh sách Người theo dõi đã quét ở Pha 1
  if (skipMutuals && followersSet.has(username)) {
    return {
      action: ACTION_DECISION.SKIP_MUTUAL,
      reason: 'Đang theo dõi bạn (đối chiếu từ danh sách Người theo dõi)',
      user
    };
  }

  // 4. Đối chiếu Whitelist
  if (whitelistSet.has(username) || (displayName && whitelistSet.has(normalizeText(displayName)))) {
    return {
      action: ACTION_DECISION.SKIP_WHITELIST,
      reason: 'Nằm trong danh sách giữ lại (Whitelist)',
      user
    };
  }

  return {
    action: ACTION_DECISION.UNFOLLOW,
    reason: isRequestedBtn ? 'Yêu cầu theo dõi đang chờ duyệt' : 'Không theo dõi lại bạn',
    user
  };
}
