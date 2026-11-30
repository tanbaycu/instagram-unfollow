import {
  ACTION_BLOCKED_PATTERNS,
  CANCEL_LABELS,
  CONFIRM_UNFOLLOW_LABELS,
  FOLLOWING_BUTTON_LABELS,
  NOT_FOLLOWING_BUTTON_LABELS,
  REQUESTED_BUTTON_LABELS,
  RESERVED_IG_PATHS,
  RUNTIME_LIMITS,
  SUGGESTED_SECTION_PATTERNS
} from '../constants/config.js';
import { normalizeText, normalizeUsername } from './classifier.js';
import { abortableSleep, computeMicroDelayMs } from './pacing.js';

const EXTENSION_ROOT_ID = 'instagram-safe-unfollow-root';

/**
 * Chuyển đổi số đếm Instagram (hỗ trợ cả Tiếng Việt "1.709", "1.028", "12,5 N", "1,2 Tr"
 * lẫn Tiếng Anh "1,709", "12.5K", "1.2M") thành số nguyên dương.
 */
export function parseInstagramCount(raw) {
  const text = String(raw ?? '').trim().toLowerCase();
  if (!text) {
    return 0;
  }

  // Bắt cụm số kèm đơn vị rút gọn (N = nghìn, Tr = triệu, K/M/B)
  const compactMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(tr|n|k|m|b)\b/i);
  if (compactMatch) {
    const num = parseFloat(compactMatch[1].replace(',', '.'));
    const unit = compactMatch[2].toLowerCase();
    const mult = unit === 'tr' || unit === 'm'
      ? 1000000
      : unit === 'b'
        ? 1000000000
        : 1000;
    return Number.isFinite(num) ? Math.round(num * mult) : 0;
  }

  // Bắt số đầy đủ có dấu chấm/phẩy ngăn cách hàng nghìn (ví dụ "1.709 người theo dõi")
  const fullMatch = text.match(/\d[\d.,]*/);
  if (!fullMatch) {
    return 0;
  }
  const digits = fullMatch[0].replace(/[^\d]/g, '');
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * Trích @username hợp lệ từ thuộc tính href của thẻ <a> trên Instagram (ví dụ "/hangxmy/").
 * Tự động loại bỏ các đường dẫn hệ thống (/explore/, /reels/, /p/, /stories/, ...).
 */
export function extractUsernameFromHref(href) {
  const raw = String(href ?? '').trim();
  if (!raw || raw.startsWith('#') || raw.startsWith('javascript:')) {
    return '';
  }

  let pathname = raw;
  try {
    if (/^https?:\/\//i.test(raw)) {
      const parsed = new URL(raw);
      if (!/instagram\.com$/i.test(parsed.hostname)) {
        return '';
      }
      pathname = parsed.pathname;
    }
  } catch {
    return '';
  }

  const segments = pathname.split('?')[0].split('#')[0].split('/').filter(Boolean);
  if (segments.length !== 1) {
    return '';
  }

  const candidate = normalizeUsername(segments[0]);
  if (!candidate || RESERVED_IG_PATHS.has(candidate)) {
    return '';
  }
  if (!/^[a-z0-9._]{1,30}$/i.test(candidate)) {
    return '';
  }
  return candidate;
}

function isElementVisible(el, win) {
  if (!el || el.isConnected === false) {
    return false;
  }
  if (typeof win?.getComputedStyle === 'function') {
    const style = win.getComputedStyle(el);
    if (style) {
      if (style.display === 'none' || style.visibility === 'hidden') {
        return false;
      }
      if (style.opacity !== '' && parseFloat(style.opacity) === 0) {
        return false;
      }
    }
  }
  if (typeof el.getClientRects === 'function') {
    const rects = el.getClientRects();
    if (rects && rects.length > 0) {
      return true;
    }
  }
  return Boolean((el.offsetWidth || 0) > 0 || (el.offsetHeight || 0) > 0);
}

function dispatchHumanClick(el, win) {
  if (!el) {
    return false;
  }

  const opts = { bubbles: true, cancelable: true, view: win || undefined };
  const events = ['pointerover', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup'];
  for (const type of events) {
    try {
      const Ctor = type.startsWith('pointer') && typeof win?.PointerEvent === 'function'
        ? win.PointerEvent
        : typeof win?.MouseEvent === 'function'
          ? win.MouseEvent
          : null;
      if (Ctor && typeof el.dispatchEvent === 'function') {
        el.dispatchEvent(new Ctor(type, opts));
      }
    } catch {
      // Bỏ qua trong môi trường test tối giản
    }
  }

  if (typeof el.click === 'function') {
    el.click();
    return true;
  }
  return false;
}

/**
 * Kiểm tra xem phần tử `target` có xuất hiện SAU vạch ngăn `boundary` trong cây DOM hay không.
 * Hỗ trợ cả trình duyệt thật (compareDocumentPosition) lẫn Fake DOM trong unit test.
 */
function isAfterBoundary(target, boundary, root) {
  if (!target || !boundary) {
    return false;
  }
  if (typeof boundary.compareDocumentPosition === 'function') {
    // Bit 4 = Node.DOCUMENT_POSITION_FOLLOWING
    return (boundary.compareDocumentPosition(target) & 4) !== 0;
  }

  // Fallback duyệt DFS theo thứ tự cây con cho môi trường kiểm thử giả lập
  let seenBoundary = false;
  let result = false;
  const walk = (node) => {
    if (!node || result) {
      return;
    }
    if (node === boundary) {
      seenBoundary = true;
    }
    if (node === target) {
      result = seenBoundary;
      return;
    }
    const children = node.children || [];
    for (const child of children) {
      walk(child);
    }
  };
  walk(root);
  return result;
}

/**
 * Tạo lớp Adapter tại ranh giới DOM Instagram Web.
 *
 * Vì sao thiết kế tách biệt `findConfirmUnfollowDialog()` và `findListModal()`:
 * - Khi ấn "Đang theo dõi" trong popup danh sách của Instagram, Instagram mở thêm một
 *   `<div role="dialog" aria-modal="true">` xác nhận ("Bỏ theo dõi" / "Hủy") đè lên trên.
 * - Tách rạch ròi hai loại dialog đảm bảo Engine luôn quét đúng modal danh sách bên dưới
 *   và bấm chính xác nút xác nhận "Bỏ theo dõi" ở lớp trên cùng.
 */
export function createInstagramDomAdapter(doc = document, win = window) {
  function isInsideExtensionUi(el) {
    if (!el || typeof el.closest !== 'function') {
      return false;
    }
    return Boolean(el.closest(`#${EXTENSION_ROOT_ID}`));
  }

  function getVisibleDialogs() {
    const nodes = Array.from(doc.querySelectorAll?.('[role="dialog"], [aria-modal="true"]') || []);
    return nodes.filter((el) => !isInsideExtensionUi(el) && isElementVisible(el, win));
  }

  function isInsideAnyDialog(el, dialogs) {
    return dialogs.some((dlg) => typeof dlg.contains === 'function' && dlg.contains(el));
  }

  function extractOwnerFromLocation() {
    const pathname = String(win?.location?.pathname || '');
    const first = pathname.split('/').filter(Boolean)[0] || '';
    const norm = normalizeUsername(first);
    if (!norm || RESERVED_IG_PATHS.has(norm)) {
      return '';
    }
    return norm;
  }

  function findProfileStatTrigger(kind, dialogs) {
    const hrefToken = kind === 'followers' ? '/followers' : '/following';
    const labelRegex = kind === 'followers'
      ? /^([\d.,]+\s*(?:tr|n|k|m|b)?)\s*(người theo dõi|followers)$/i
      : /^([\d.,]+\s*(?:tr|n|k|m|b)?)\s*(đang theo dõi|following)$/i;

    // 1. Ưu tiên thẻ <a> chuẩn dẫn tới /<user>/followers/ hoặc /<user>/following/
    const links = Array.from(doc.querySelectorAll?.(`a[href*="${hrefToken}"]`) || []);
    for (const link of links) {
      if (isInsideExtensionUi(link) || isInsideAnyDialog(link, dialogs)) {
        continue;
      }
      if (isElementVisible(link, win)) {
        return {
          element: link,
          count: parseInstagramCount(link.textContent)
        };
      }
    }

    // 2. Fallback khớp chính xác cấu trúc <span><span>1.028</span> đang theo dõi</span>
    const scope = doc.querySelector?.('header') || doc.querySelector?.('main') || doc.body;
    const candidates = Array.from(scope?.querySelectorAll?.('a, button, li, span, div') || []);
    let bestEl = null;
    let bestTextLen = Infinity;

    for (const el of candidates) {
      if (isInsideExtensionUi(el) || isInsideAnyDialog(el, dialogs) || !isElementVisible(el, win)) {
        continue;
      }
      const text = normalizeText(el.textContent);
      if (!text || text.length > 48) {
        continue;
      }
      if (labelRegex.test(text) && text.length <= bestTextLen) {
        bestEl = el.closest?.('a, button, [role="link"], [role="button"]') || el;
        bestTextLen = text.length;
      }
    }

    if (bestEl) {
      return {
        element: bestEl,
        count: parseInstagramCount(bestEl.textContent)
      };
    }

    return { element: null, count: 0 };
  }

  return {
    /**
     * Đọc thông tin trang hồ sơ hiện tại: @username chủ tài khoản,
     * nút mở & số lượng "Người theo dõi" (ví dụ 1.709) và "Đang theo dõi" (ví dụ 1.028).
     */
    getProfileContext() {
      const dialogs = getVisibleDialogs();
      const followers = findProfileStatTrigger('followers', dialogs);
      const following = findProfileStatTrigger('following', dialogs);
      return {
        ownerUsername: extractOwnerFromLocation(),
        followersTrigger: followers.element,
        followersCount: followers.count,
        followingTrigger: following.element,
        followingCount: following.count
      };
    },

    /**
     * Phát hiện yêu cầu xác minh CAPTCHA/Challenge hoặc hộp thoại chặn thao tác
     * ("Hãy thử lại sau" / "Try Again Later") từ Instagram.
     * Lưu ý an toàn: TUYỆT ĐỐI KHÔNG tự thao tác hay vượt CAPTCHA.
     */
    hasSecurityOrActionBlock() {
      const pathname = String(win?.location?.pathname || '').toLowerCase();
      if (pathname.includes('/challenge/')) {
        return {
          blocked: true,
          isCaptcha: true,
          reason: 'Instagram yêu cầu xác minh bảo mật (Challenge). Đã tạm dừng an toàn.'
        };
      }

      const captchaNodes = Array.from(
        doc.querySelectorAll?.('iframe[src*="captcha"], iframe[src*="recaptcha"], [id*="captcha"]') || []
      );
      for (const node of captchaNodes) {
        if (!isInsideExtensionUi(node) && isElementVisible(node, win)) {
          return {
            blocked: true,
            isCaptcha: true,
            reason: 'Phát hiện xác minh CAPTCHA từ Instagram. Đã tạm dừng — vui lòng tự xác minh rồi bấm Tiếp tục.'
          };
        }
      }

      const dialogs = getVisibleDialogs();
      for (const dlg of dialogs) {
        const text = normalizeText(dlg.textContent);
        if (ACTION_BLOCKED_PATTERNS.some((pattern) => text.includes(pattern))) {
          return {
            blocked: true,
            isCaptcha: false,
            reason: 'Instagram vừa hiển thị cảnh báo giới hạn thao tác ("Hãy thử lại sau"). Đã tự động tạm dừng an toàn để bảo vệ tài khoản.'
          };
        }
      }

      return { blocked: false, isCaptcha: false, reason: '' };
    },

    /**
     * Tìm hộp thoại xác nhận "Bỏ theo dõi" / "Unfollow" đang nổi ở lớp trên cùng.
     * Khớp chính xác nút <button class="_a9-- _ap36 _a9-_" tabindex="0">Bỏ theo dõi</button>.
     */
    findConfirmUnfollowDialog() {
      const dialogs = getVisibleDialogs();
      for (let i = dialogs.length - 1; i >= 0; i -= 1) {
        const dlg = dialogs[i];
        // Hộp thoại xác nhận không chứa ô input tìm kiếm danh sách
        if (dlg.querySelector?.('input')) {
          continue;
        }
        const buttons = Array.from(dlg.querySelectorAll?.('button, [role="button"]') || []);
        let confirmBtn = null;
        let cancelBtn = null;

        for (const btn of buttons) {
          if (!isElementVisible(btn, win)) {
            continue;
          }
          const txt = normalizeText(btn.textContent);
          if (CONFIRM_UNFOLLOW_LABELS.includes(txt)) {
            confirmBtn = btn;
          } else if (CANCEL_LABELS.includes(txt)) {
            cancelBtn = btn;
          }
        }

        if (confirmBtn) {
          return { dialogEl: dlg, confirmBtn, cancelBtn };
        }
      }
      return null;
    },

    /**
     * Tìm modal danh sách ("Người theo dõi" hoặc "Đang theo dõi") đang mở,
     * loại trừ hộp thoại xác nhận "Bỏ theo dõi" ở lớp trên.
     */
    findListModal() {
      const confirmInfo = this.findConfirmUnfollowDialog();
      const dialogs = getVisibleDialogs();

      for (const dlg of dialogs) {
        if (confirmInfo && dlg === confirmInfo.dialogEl) {
          continue;
        }

        let kind = '';
        const headings = Array.from(
          dlg.querySelectorAll?.('h1, h2, h3, [role="heading"], div, span') || []
        );
        for (const node of headings) {
          const text = normalizeText(node.textContent);
          if (!text || text.length > 32) {
            continue;
          }
          if (text === 'người theo dõi' || text === 'followers') {
            kind = 'followers';
            break;
          }
          if (text === 'đang theo dõi' || text === 'following') {
            kind = 'following';
            break;
          }
        }

        if (!kind) {
          const pathname = String(win?.location?.pathname || '').toLowerCase();
          if (pathname.includes('/followers')) {
            kind = 'followers';
          } else if (pathname.includes('/following')) {
            kind = 'following';
          }
        }

        if (kind || dlg.querySelector?.('input')) {
          return { modalEl: dlg, kind: kind || 'unknown' };
        }
      }

      return null;
    },

    openFollowersModal() {
      const { followersTrigger } = this.getProfileContext();
      if (!followersTrigger) {
        return false;
      }
      return dispatchHumanClick(followersTrigger, win);
    },

    openFollowingModal() {
      const { followingTrigger } = this.getProfileContext();
      if (!followingTrigger) {
        return false;
      }
      return dispatchHumanClick(followingTrigger, win);
    },

    /**
     * Đóng modal danh sách hiện tại (ví dụ đóng "Người theo dõi" sau khi quét đủ để chuyển sang "Đang theo dõi").
     */
    closeListModal(modalEl) {
      if (!modalEl) {
        return false;
      }

      const closeCandidates = Array.from(
        modalEl.querySelectorAll?.(
          'button[aria-label="Đóng"], button[aria-label="Close"], [role="button"][aria-label="Đóng"], [role="button"][aria-label="Close"], svg[aria-label="Đóng"], svg[aria-label="Close"]'
        ) || []
      );
      for (const node of closeCandidates) {
        const clickable = node.closest?.('button, [role="button"]') || node;
        if (isElementVisible(clickable, win)) {
          return dispatchHumanClick(clickable, win);
        }
      }

      // Fallback: nút đầu tiên ở góc trên cùng của modal (nút dấu X)
      const buttons = Array.from(modalEl.querySelectorAll?.('button, [role="button"]') || []);
      for (const btn of buttons) {
        if (!isElementVisible(btn, win)) {
          continue;
        }
        const txt = normalizeText(btn.textContent);
        if (!txt && btn.querySelector?.('svg')) {
          return dispatchHumanClick(btn, win);
        }
      }

      return false;
    },

    /**
     * Kiểm tra modal có đang hiện vòng xoay tải dữ liệu hay không.
     */
    hasLoadingSpinner(modalEl) {
      if (!modalEl || typeof modalEl.querySelectorAll !== 'function') {
        return false;
      }
      const spinners = Array.from(
        modalEl.querySelectorAll('[role="progressbar"], svg[aria-label*="Đang tải"], svg[aria-label*="Loading"]')
      );
      return spinners.some((el) => isElementVisible(el, win));
    },

    /**
     * Tìm tiêu đề phân cách "Gợi ý cho bạn" / "Suggested for you" bên trong modal
     * để dừng quét trước khi chạm vào danh sách người lạ gợi ý.
     */
    findSuggestedBoundaryElement(modalEl) {
      if (!modalEl || typeof modalEl.querySelectorAll !== 'function') {
        return null;
      }
      const nodes = Array.from(modalEl.querySelectorAll('h1, h2, h3, h4, span, div'));
      for (const el of nodes) {
        if (!isElementVisible(el, win)) {
          continue;
        }
        const text = normalizeText(el.textContent);
        if (text && text.length <= 40 && SUGGESTED_SECTION_PATTERNS.includes(text)) {
          return el;
        }
      }
      return null;
    },

    /**
     * Tìm vùng cuộn dọc (scroll container) thực tế chứa danh sách người dùng bên trong modal.
     */
    findScrollContainer(modalEl) {
      if (!modalEl) {
        return null;
      }

      const firstLink = Array.from(modalEl.querySelectorAll?.('a[href]') || [])
        .find((a) => Boolean(extractUsernameFromHref(a.getAttribute?.('href') || a.href)));

      let overflowCandidate = null;
      if (firstLink) {
        let cur = firstLink.parentElement;
        while (cur && cur !== modalEl && cur !== doc.body) {
          const style = typeof win?.getComputedStyle === 'function' ? win.getComputedStyle(cur) : null;
          const overflowY = style?.overflowY || '';
          const scrollableCss = overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
          const hasOverflow = (cur.scrollHeight || 0) > (cur.clientHeight || 0) + 4;

          if (scrollableCss && hasOverflow) {
            return cur;
          }
          if (scrollableCss && !overflowCandidate && (cur.clientHeight || 0) >= 140) {
            overflowCandidate = cur;
          }
          cur = cur.parentElement;
        }
      }

      const allDescendants = Array.from(modalEl.querySelectorAll?.('*') || []);
      let best = null;
      let bestDelta = 0;
      for (const el of allDescendants) {
        const delta = (el.scrollHeight || 0) - (el.clientHeight || 0);
        if (delta > bestDelta && (el.clientHeight || 0) >= 140) {
          best = el;
          bestDelta = delta;
        }
      }

      return best || overflowCandidate || modalEl;
    },

    /**
     * Quét toàn bộ dòng tài khoản hiện đang render bên trong modal (trước vùng "Gợi ý cho bạn").
     * - Pha 1 (`requireFollowButton: false`): thu thập nhanh mọi @username trong "Người theo dõi".
     * - Pha 2 (`requireFollowButton: true`): thu thập kèm nút "Đang theo dõi" trong "Đang theo dõi".
     */
    getModalUserRows(modalEl, { requireFollowButton = false } = {}) {
      if (!modalEl || typeof modalEl.querySelectorAll !== 'function') {
        return [];
      }

      const boundaryEl = this.findSuggestedBoundaryElement(modalEl);
      const links = Array.from(modalEl.querySelectorAll('a[href]'));
      const seenUsernames = new Set();
      const rows = [];

      for (const link of links) {
        if (!isElementVisible(link, win)) {
          continue;
        }
        const username = extractUsernameFromHref(link.getAttribute?.('href') || link.href);
        if (!username || seenUsernames.has(username)) {
          continue;
        }
        if (boundaryEl && isAfterBoundary(link, boundaryEl, modalEl)) {
          continue;
        }

        // Tìm phần tử dòng (rowEl) bao trọn link và nút hành động mà chỉ chứa đúng 1 user
        const rowEl = findSingleUserRow(link, username, modalEl);
        if (boundaryEl && isAfterBoundary(rowEl, boundaryEl, modalEl)) {
          continue;
        }

        const buttonInfo = findRowActionButton(rowEl, win);
        if (requireFollowButton && !buttonInfo.buttonEl) {
          continue;
        }

        seenUsernames.add(username);
        rows.push({
          rowEl,
          buttonEl: buttonInfo.buttonEl,
          buttonText: buttonInfo.buttonText,
          username,
          displayName: extractRowDisplayName(rowEl, username, buttonInfo.buttonText)
        });
      }

      return rows;
    },

    scrollRowIntoView(rowEl) {
      if (rowEl && typeof rowEl.scrollIntoView === 'function') {
        try {
          rowEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        } catch {
          rowEl.scrollIntoView(false);
        }
      }
    },

    /**
     * Cuộn danh sách trong modal xuống để Instagram tải tiếp trang người dùng mới.
     */
    scrollModalDown(scrollContainer, retryIndex = 0) {
      if (!scrollContainer) {
        return false;
      }

      const clientHeight = scrollContainer.clientHeight || 420;
      const step = Math.max(360, Math.round(clientHeight * 0.9));

      // Nhích lên nhẹ ở lần thử thứ 3 và thứ 6 để đánh thức IntersectionObserver bị khựng
      if ((retryIndex === 2 || retryIndex === 5) && typeof scrollContainer.scrollTop === 'number') {
        scrollContainer.scrollTop = Math.max(0, scrollContainer.scrollTop - 140);
      }

      if (typeof scrollContainer.scrollBy === 'function') {
        try {
          scrollContainer.scrollBy({ top: step, behavior: 'smooth' });
        } catch {
          scrollContainer.scrollTop = (scrollContainer.scrollTop || 0) + step;
        }
      } else if (typeof scrollContainer.scrollTop === 'number') {
        scrollContainer.scrollTop += step;
      }

      try {
        const EventCtor = typeof win?.Event === 'function' ? win.Event : null;
        if (EventCtor && typeof scrollContainer.dispatchEvent === 'function') {
          scrollContainer.dispatchEvent(new EventCtor('scroll', { bubbles: true }));
        }
      } catch {
        // Không gián đoạn trong môi trường kiểm thử
      }

      return true;
    },

    /**
     * Thực hiện quy trình bỏ theo dõi 2 bước của Instagram:
     * 1. Click nút "Đang theo dõi" trên dòng tài khoản.
     * 2. Chờ hộp thoại xác nhận nổi lên -> nghỉ nhịp mắt -> click nút "Bỏ theo dõi".
     * 3. Xác minh nút trên dòng đã chuyển sang "Theo dõi" (hoặc rời khỏi DOM).
     */
    async performTwoStepUnfollow(row, { signal, timing = {}, randomFn = Math.random } = {}) {
      if (!row?.buttonEl) {
        return false;
      }

      const confirmTimeoutMs = timing.CONFIRM_DIALOG_TIMEOUT_MS ?? RUNTIME_LIMITS.CONFIRM_DIALOG_TIMEOUT_MS;
      const verifyTimeoutMs = timing.VERIFY_UNFOLLOW_TIMEOUT_MS ?? RUNTIME_LIMITS.VERIFY_UNFOLLOW_TIMEOUT_MS;
      const pollMs = timing.VERIFY_POLL_INTERVAL_MS ?? RUNTIME_LIMITS.VERIFY_POLL_INTERVAL_MS;
      const beatMin = timing.CONFIRM_BEAT_MIN_MS ?? RUNTIME_LIMITS.CONFIRM_BEAT_MIN_MS;
      const beatMax = timing.CONFIRM_BEAT_MAX_MS ?? RUNTIME_LIMITS.CONFIRM_BEAT_MAX_MS;

      // Bước 1: Click nút "Đang theo dõi"
      dispatchHumanClick(row.buttonEl, win);

      // Bước 2: Chờ hộp thoại xác nhận "Bỏ theo dõi" xuất hiện
      const confirmDeadline = Date.now() + Math.max(100, confirmTimeoutMs);
      let confirmDialog = null;

      while (Date.now() <= confirmDeadline) {
        if (signal?.aborted) {
          return false;
        }
        // Trường hợp Instagram bỏ theo dõi ngay không cần popup xác nhận
        if (isRowUnfollowedNow(row.buttonEl)) {
          return true;
        }
        confirmDialog = this.findConfirmUnfollowDialog();
        if (confirmDialog?.confirmBtn) {
          break;
        }
        const slept = await abortableSleep(pollMs, { signal, tickIntervalMs: pollMs });
        if (!slept) {
          return false;
        }
      }

      if (confirmDialog?.confirmBtn) {
        // Bước 3: Nhịp mắt tự nhiên trước khi xác nhận "Bỏ theo dõi"
        const beatMs = computeMicroDelayMs(beatMin, beatMax, randomFn);
        if (!(await abortableSleep(beatMs, { signal, tickIntervalMs: Math.min(80, beatMs || 50) }))) {
          return false;
        }
        dispatchHumanClick(confirmDialog.confirmBtn, win);
      }

      // Bước 4: Xác minh hộp thoại xác nhận đã đóng và nút đã đổi sang "Theo dõi"
      const verifyDeadline = Date.now() + Math.max(100, verifyTimeoutMs);
      while (Date.now() <= verifyDeadline) {
        if (signal?.aborted) {
          return false;
        }
        const confirmStillOpen = Boolean(this.findConfirmUnfollowDialog());
        if (!confirmStillOpen && isRowUnfollowedNow(row.buttonEl)) {
          return true;
        }
        const slept = await abortableSleep(pollMs, { signal, tickIntervalMs: pollMs });
        if (!slept) {
          return false;
        }
      }

      return isRowUnfollowedNow(row.buttonEl);
    },

    decorateRow(rowEl, state) {
      if (!rowEl || typeof rowEl.setAttribute !== 'function') {
        return;
      }
      if (!state) {
        rowEl.removeAttribute?.('data-ig-unfollow-state');
      } else {
        rowEl.setAttribute('data-ig-unfollow-state', state);
      }
    },

    clearActiveDecorations() {
      const nodes = doc.querySelectorAll?.('[data-ig-unfollow-state="active"]') || [];
      for (const el of nodes) {
        el.removeAttribute?.('data-ig-unfollow-state');
      }
    }
  };
}

function isRowUnfollowedNow(buttonEl) {
  if (!buttonEl || buttonEl.isConnected === false) {
    return true;
  }
  const txt = normalizeText(buttonEl.textContent);
  if (!txt) {
    return false;
  }
  return NOT_FOLLOWING_BUTTON_LABELS.includes(txt);
}

function findSingleUserRow(linkEl, username, modalEl) {
  let cur = linkEl.parentElement;
  let best = linkEl.parentElement || linkEl;
  let depth = 0;

  while (cur && cur !== modalEl && depth < 8) {
    const innerLinks = Array.from(cur.querySelectorAll?.('a[href]') || []);
    const otherUser = innerLinks.some((a) => {
      const u = extractUsernameFromHref(a.getAttribute?.('href') || a.href);
      return Boolean(u && u !== username);
    });
    if (otherUser) {
      break;
    }
    best = cur;
    if (cur.querySelector?.('button, [role="button"]')) {
      break;
    }
    cur = cur.parentElement;
    depth += 1;
  }

  return best;
}

function findRowActionButton(rowEl, win) {
  if (!rowEl || typeof rowEl.querySelectorAll !== 'function') {
    return { buttonEl: null, buttonText: '' };
  }

  const knownLabels = [
    ...FOLLOWING_BUTTON_LABELS,
    ...REQUESTED_BUTTON_LABELS,
    ...NOT_FOLLOWING_BUTTON_LABELS
  ];

  const buttons = Array.from(rowEl.querySelectorAll('button, [role="button"]'));
  for (const btn of buttons) {
    if (!isElementVisible(btn, win)) {
      continue;
    }
    const text = normalizeText(btn.textContent);
    if (knownLabels.includes(text)) {
      return {
        buttonEl: btn,
        buttonText: String(btn.textContent || '').trim()
      };
    }
  }

  return { buttonEl: null, buttonText: '' };
}

function extractRowDisplayName(rowEl, username, buttonText) {
  if (!rowEl) {
    return '';
  }
  const btnNorm = normalizeText(buttonText);
  const lines = String(rowEl.textContent || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const norm = normalizeText(line);
    if (norm && norm !== username && norm !== btnNorm && norm !== 'xóa' && norm !== 'remove') {
      return line;
    }
  }
  return '';
}
