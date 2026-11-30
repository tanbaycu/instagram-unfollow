/**
 * Cấu hình tập trung cho tiện ích Instagram Safe Unfollow (2-Phase Engine).
 *
 * Vì sao Instagram cần cấu hình tách biệt với TikTok:
 * - Instagram Web không hiển thị nhãn "Bạn bè" trong tab Đang theo dõi,
 *   nên cần pha quét "Người theo dõi" trước để lưu lại tập tài khoản theo dõi chéo.
 * - Instagram siết ngưỡng tốc độ bỏ theo dõi chặt hơn và có hộp thoại xác nhận 2 bước,
 *   nên mức mặc định ưu tiên nhịp ổn định (3.2–5.8s) kết hợp nghỉ giải lao theo đợt.
 */

export const STORAGE_KEYS = {
  SETTINGS: 'ig_safe_unfollow_settings_v1',
  FOLLOWERS_SNAPSHOT: 'ig_safe_unfollow_followers_v1',
  TOTAL_STATS: 'ig_safe_unfollow_total_stats_v1',
  UI_STATE: 'ig_safe_unfollow_ui_state_v1'
};

export const ENGINE_STATUS = {
  IDLE: 'IDLE',
  SCANNING_FOLLOWERS: 'SCANNING_FOLLOWERS',
  UNFOLLOWING: 'UNFOLLOWING',
  COOLDOWN: 'COOLDOWN',
  PAUSED: 'PAUSED',
  COMPLETED: 'COMPLETED',
  ERROR: 'ERROR'
};

export const ACTION_DECISION = {
  UNFOLLOW: 'UNFOLLOW',
  SKIP_MUTUAL: 'SKIP_MUTUAL',
  SKIP_WHITELIST: 'SKIP_WHITELIST',
  SKIP_NOT_FOLLOWING: 'SKIP_NOT_FOLLOWING',
  SKIP_UNKNOWN: 'SKIP_UNKNOWN'
};

/**
 * Các mức tốc độ được tối ưu riêng cho Instagram Web (~1.000+ đang theo dõi).
 */
export const SPEED_PRESETS = {
  BALANCED: {
    id: 'BALANCED',
    label: 'Chuẩn IG (1k)',
    hint: '3.2 – 5.8s · nghỉ 45s / 25 người',
    minDelayMs: 3200,
    maxDelayMs: 5800,
    batchSize: 25,
    batchCooldownMs: 45000,
    maxUnfollowsPerSession: 250
  },
  FAST: {
    id: 'FAST',
    label: 'Nhanh vừa',
    hint: '2.0 – 3.8s · nghỉ 35s / 35 người',
    minDelayMs: 2000,
    maxDelayMs: 3800,
    batchSize: 35,
    batchCooldownMs: 35000,
    maxUnfollowsPerSession: 1100
  },
  SAFE: {
    id: 'SAFE',
    label: 'An toàn cao',
    hint: '5.0 – 8.5s · nghỉ 60s / 20 người',
    minDelayMs: 5000,
    maxDelayMs: 8500,
    batchSize: 20,
    batchCooldownMs: 60000,
    maxUnfollowsPerSession: 150
  },
  CUSTOM: {
    id: 'CUSTOM',
    label: 'Tùy chỉnh',
    hint: 'Tự đặt nhịp chờ (từ 1.2s)'
  }
};

export const DEFAULT_SETTINGS = {
  preset: 'BALANCED',
  minDelayMs: SPEED_PRESETS.BALANCED.minDelayMs,
  maxDelayMs: SPEED_PRESETS.BALANCED.maxDelayMs,
  batchSize: SPEED_PRESETS.BALANCED.batchSize,
  batchCooldownMs: SPEED_PRESETS.BALANCED.batchCooldownMs,
  maxUnfollowsPerSession: SPEED_PRESETS.BALANCED.maxUnfollowsPerSession,
  skipMutuals: true,
  includeRequested: false,
  whitelistRaw: ''
};

/**
 * Nhãn văn bản đã chuẩn hóa chữ thường trên giao diện Instagram Web (Tiếng Việt & Tiếng Anh).
 */
export const FOLLOWING_BUTTON_LABELS = [
  'đang theo dõi',
  'following'
];

export const REQUESTED_BUTTON_LABELS = [
  'đã yêu cầu',
  'requested'
];

export const NOT_FOLLOWING_BUTTON_LABELS = [
  'theo dõi',
  'theo dõi lại',
  'follow',
  'follow back'
];

export const CONFIRM_UNFOLLOW_LABELS = [
  'bỏ theo dõi',
  'unfollow'
];

export const CANCEL_LABELS = [
  'hủy',
  'cancel'
];

export const SUGGESTED_SECTION_PATTERNS = [
  'gợi ý cho bạn',
  'đề xuất cho bạn',
  'suggested for you'
];

export const ACTION_BLOCKED_PATTERNS = [
  'hãy thử lại sau',
  'try again later',
  'chúng tôi hạn chế một số hoạt động',
  'we restrict certain activity',
  'action blocked',
  'hành động bị chặn'
];

export const RESERVED_IG_PATHS = new Set([
  '',
  'explore',
  'reels',
  'reel',
  'direct',
  'accounts',
  'stories',
  'p',
  'tv',
  'about',
  'legal',
  'developer',
  'api',
  'challenge',
  'session',
  'notifications'
]);

/**
 * Các hằng số nhịp độ nội bộ cho Pha 1 (quét đọc) và Pha 2 (hủy 2 bước).
 */
export const RUNTIME_LIMITS = {
  MIN_ALLOWED_DELAY_MS: 1200,
  PRE_CLICK_MIN_MS: 140,
  PRE_CLICK_MAX_MS: 280,
  CONFIRM_BEAT_MIN_MS: 220,
  CONFIRM_BEAT_MAX_MS: 420,
  MUTUAL_SCAN_MIN_MS: 60,
  MUTUAL_SCAN_MAX_MS: 110,
  FOLLOWER_SCROLL_MIN_MS: 850,
  FOLLOWER_SCROLL_MAX_MS: 1350,
  FOLLOWER_EMPTY_SCROLL_RETRIES: 10,
  FOLLOWER_MIN_COMPLETENESS_RATIO: 0.92,
  FOLLOWING_SCROLL_SETTLE_MS: 1250,
  FOLLOWING_EMPTY_SCROLL_RETRIES: 6,
  MODAL_OPEN_TIMEOUT_MS: 6500,
  MODAL_CLOSE_TIMEOUT_MS: 3500,
  MODAL_POLL_INTERVAL_MS: 180,
  CONFIRM_DIALOG_TIMEOUT_MS: 2600,
  VERIFY_UNFOLLOW_TIMEOUT_MS: 2600,
  VERIFY_POLL_INTERVAL_MS: 110,
  MAX_CONSECUTIVE_FAILURES: 3,
  MAX_RATE_LIMIT_WAVES: 1,
  RATE_LIMIT_BACKOFF_MS: 180000,
  MAX_LOG_ENTRIES: 60
};
