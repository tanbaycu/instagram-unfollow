import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInstagramDomAdapter,
  extractUsernameFromHref,
  parseInstagramCount
} from '../src/core/dom-adapter.js';

function createFakeEl({
  tagName = 'DIV',
  attrs = {},
  textContent = '',
  style = {},
  offsetWidth = 120,
  offsetHeight = 36,
  clientHeight = 36,
  scrollHeight = 36,
  onClick = null
} = {}) {
  const attributes = new Map(Object.entries(attrs));
  const children = [];

  const el = {
    tagName: tagName.toUpperCase(),
    parentElement: null,
    children,
    isConnected: true,
    offsetWidth,
    offsetHeight,
    clientHeight,
    scrollHeight,
    scrollTop: 0,
    _style: { display: 'block', visibility: 'visible', opacity: '1', ...style },
    _clicked: 0,
    get textContent() {
      if (children.length === 0) {
        return textContent;
      }
      return [textContent, ...children.map((c) => c.textContent)].filter(Boolean).join('\n');
    },
    set textContent(v) {
      textContent = String(v);
      children.length = 0;
    },
    appendChild(child) {
      child.parentElement = el;
      children.push(child);
      return child;
    },
    remove() {
      el.isConnected = false;
      if (el.parentElement) {
        const idx = el.parentElement.children.indexOf(el);
        if (idx >= 0) {
          el.parentElement.children.splice(idx, 1);
        }
        el.parentElement = null;
      }
    },
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null;
    },
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    removeAttribute(name) {
      attributes.delete(name);
    },
    getClientRects() {
      return el.offsetWidth > 0 && el.offsetHeight > 0 ? [{ width: el.offsetWidth, height: el.offsetHeight }] : [];
    },
    contains(target) {
      if (target === el) {
        return true;
      }
      return children.some((c) => c.contains(target));
    },
    matches(selector) {
      return matchesSelector(el, selector);
    },
    closest(selector) {
      let cur = el;
      while (cur) {
        if (cur.matches(selector)) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    },
    querySelectorAll(selector) {
      const results = [];
      const walk = (node) => {
        for (const child of node.children) {
          if (matchesSelector(child, selector)) {
            results.push(child);
          }
          walk(child);
        }
      };
      walk(el);
      return results;
    },
    querySelector(selector) {
      return el.querySelectorAll(selector)[0] || null;
    },
    click() {
      el._clicked += 1;
      if (typeof onClick === 'function') {
        onClick(el);
      }
    },
    scrollIntoView() {},
    scrollBy({ top = 0 } = {}) {
      el.scrollTop += top;
    },
    dispatchEvent() {
      return true;
    }
  };

  return el;
}

function matchesSelector(el, selectorList) {
  const selectors = selectorList.split(',').map((s) => s.trim()).filter(Boolean);
  return selectors.some((sel) => {
    if (sel === '*') {
      return true;
    }
    const tagMatch = sel.match(/^([a-zA-Z0-9]+)?(.*)$/);
    const tagPart = tagMatch?.[1];
    const rest = tagMatch?.[2] || '';
    if (tagPart && el.tagName !== tagPart.toUpperCase()) {
      return false;
    }
    const attrMatches = [...rest.matchAll(/\[([^=\]*]+)(\*)?(?:="([^"]+)")?\]/g)];
    if (attrMatches.length === 0 && !tagPart) {
      return false;
    }
    return attrMatches.every(([, attrName, containsFlag, expected]) => {
      const actual = el.getAttribute(attrName);
      if (actual === null) {
        return false;
      }
      if (expected === undefined) {
        return true;
      }
      return containsFlag === '*' ? actual.includes(expected) : actual === expected;
    });
  });
}

test('parseInstagramCount và extractUsernameFromHref xử lý chuẩn định dạng Instagram Việt/Anh', () => {
  assert.equal(parseInstagramCount('1.709'), 1709);
  assert.equal(parseInstagramCount('1.028 đang theo dõi'), 1028);
  assert.equal(parseInstagramCount('12,5 N người theo dõi'), 12500);
  assert.equal(parseInstagramCount('1.2M followers'), 1200000);

  assert.equal(extractUsernameFromHref('/hangxmy/'), 'hangxmy');
  assert.equal(extractUsernameFromHref('https://www.instagram.com/p_tam.28/'), 'p_tam.28');
  assert.equal(extractUsernameFromHref('/explore/'), '');
  assert.equal(extractUsernameFromHref('/tanbaycu/following/'), '');
});

test('DOM adapter nhận đúng 4 phần tử HTML Instagram người dùng cung cấp, tách 2 dialog chồng nhau và dừng trước Gợi ý cho bạn', async () => {
  const body = createFakeEl({ tagName: 'BODY', offsetWidth: 1280, offsetHeight: 800 });
  const header = createFakeEl({ tagName: 'HEADER' });

  // Phần tử 1 & 2 từ người dùng: "1.709 người theo dõi" và "1.028 đang theo dõi"
  const followersLink = createFakeEl({ tagName: 'A', attrs: { href: '/tanbaycu/followers/' } });
  const followersNumSpan = createFakeEl({
    tagName: 'SPAN',
    attrs: { class: 'html-span xdj266r x14z9mp xat24cr' },
    textContent: '1.709'
  });
  followersLink.appendChild(followersNumSpan);
  followersLink.appendChild(createFakeEl({ tagName: 'SPAN', textContent: ' người theo dõi' }));

  const followingLink = createFakeEl({ tagName: 'A', attrs: { href: '/tanbaycu/following/' } });
  const followingWrapSpan = createFakeEl({
    tagName: 'SPAN',
    attrs: { class: 'x1lliihq x1plvlek', dir: 'auto' }
  });
  followingWrapSpan.appendChild(
    createFakeEl({
      tagName: 'SPAN',
      attrs: { class: 'html-span xdj266r' },
      textContent: '1.028'
    })
  );
  followingWrapSpan.appendChild(createFakeEl({ tagName: 'SPAN', textContent: ' đang theo dõi' }));
  followingLink.appendChild(followingWrapSpan);

  header.appendChild(followersLink);
  header.appendChild(followingLink);
  body.appendChild(header);

  // Modal danh sách "Đang theo dõi" (Dialog tầng 1)
  const listModal = createFakeEl({
    tagName: 'DIV',
    attrs: { role: 'dialog', 'aria-modal': 'true' },
    offsetWidth: 420,
    offsetHeight: 540,
    clientHeight: 540,
    scrollHeight: 540
  });
  listModal.appendChild(createFakeEl({ tagName: 'H1', textContent: 'Đang theo dõi' }));
  listModal.appendChild(createFakeEl({ tagName: 'INPUT', attrs: { placeholder: 'Tìm kiếm' } }));

  const scrollBox = createFakeEl({
    tagName: 'DIV',
    style: { overflowY: 'auto' },
    offsetWidth: 400,
    offsetHeight: 400,
    clientHeight: 400,
    scrollHeight: 1400
  });
  listModal.appendChild(scrollBox);

  // Dòng tài khoản @hangxmy với phần tử 3: <div class="_ap3a _aaco _aacw _aad6 _aade" dir="auto">Đang theo dõi</div>
  const rowHangxmy = createFakeEl({ tagName: 'DIV' });
  rowHangxmy.appendChild(createFakeEl({ tagName: 'A', attrs: { href: '/hangxmy/' }, textContent: 'hangxmy' }));
  const btnFollowing = createFakeEl({
    tagName: 'BUTTON',
    attrs: { type: 'button' },
    onClick: () => {
      // Mở Dialog xác nhận tầng 2 chứa phần tử 4: <button class="_a9-- _ap36 _a9-_" tabindex="0">Bỏ theo dõi</button>
      const confirmDialog = createFakeEl({
        tagName: 'DIV',
        attrs: { role: 'dialog', 'aria-modal': 'true' },
        offsetWidth: 380,
        offsetHeight: 220
      });
      confirmDialog.appendChild(
        createFakeEl({ tagName: 'SPAN', textContent: 'Nếu đổi ý, bạn sẽ phải yêu cầu theo dõi lại @hangxmy.' })
      );
      const confirmBtn = createFakeEl({
        tagName: 'BUTTON',
        attrs: { class: '_a9-- _ap36 _a9-_', tabindex: '0' },
        textContent: 'Bỏ theo dõi',
        onClick: () => {
          btnFollowing.textContent = 'Theo dõi';
          confirmDialog.remove();
        }
      });
      const cancelBtn = createFakeEl({
        tagName: 'BUTTON',
        attrs: { class: '_a9-- _ap36 _a9_1', tabindex: '0' },
        textContent: 'Hủy'
      });
      confirmDialog.appendChild(confirmBtn);
      confirmDialog.appendChild(cancelBtn);
      body.appendChild(confirmDialog);
    }
  });
  btnFollowing.appendChild(
    createFakeEl({
      tagName: 'DIV',
      attrs: { class: '_ap3a _aaco _aacw _aad6 _aade', dir: 'auto' },
      textContent: 'Đang theo dõi'
    })
  );
  rowHangxmy.appendChild(btnFollowing);
  scrollBox.appendChild(rowHangxmy);

  // Vạch ngăn "Gợi ý cho bạn" + người lạ gợi ý bên dưới (KHÔNG được quét vào danh sách!)
  scrollBox.appendChild(createFakeEl({ tagName: 'SPAN', textContent: 'Gợi ý cho bạn' }));
  const suggestedRow = createFakeEl({ tagName: 'DIV' });
  suggestedRow.appendChild(createFakeEl({ tagName: 'A', attrs: { href: '/stranger_99/' }, textContent: 'stranger_99' }));
  suggestedRow.appendChild(createFakeEl({ tagName: 'BUTTON', textContent: 'Theo dõi' }));
  scrollBox.appendChild(suggestedRow);

  body.appendChild(listModal);

  const doc = {
    body,
    documentElement: body,
    querySelectorAll: (s) => body.querySelectorAll(s),
    querySelector: (s) => body.querySelector(s)
  };
  const win = {
    location: { pathname: '/tanbaycu/' },
    getComputedStyle: (el) => el._style || {}
  };

  const adapter = createInstagramDomAdapter(doc, win);
  const ctx = adapter.getProfileContext();

  assert.equal(ctx.ownerUsername, 'tanbaycu');
  assert.equal(ctx.followersCount, 1709);
  assert.equal(ctx.followingCount, 1028);

  const listInfo = adapter.findListModal();
  assert.equal(listInfo.modalEl, listModal);
  assert.equal(listInfo.kind, 'following');
  assert.equal(adapter.findScrollContainer(listModal), scrollBox);

  // Chỉ lấy @hangxmy, bỏ qua @stranger_99 nằm sau "Gợi ý cho bạn"
  const rows = adapter.getModalUserRows(listModal, { requireFollowButton: true });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].username, 'hangxmy');
  assert.equal(rows[0].buttonText, 'Đang theo dõi');

  // Thực hiện bỏ theo dõi 2 bước -> bấm "Đang theo dõi" -> bấm "Bỏ theo dõi" trong dialog xác nhận
  const ok = await adapter.performTwoStepUnfollow(rows[0], {
    timing: {
      CONFIRM_DIALOG_TIMEOUT_MS: 300,
      VERIFY_UNFOLLOW_TIMEOUT_MS: 300,
      VERIFY_POLL_INTERVAL_MS: 15,
      CONFIRM_BEAT_MIN_MS: 5,
      CONFIRM_BEAT_MAX_MS: 10
    }
  });
  assert.equal(ok, true);
  assert.equal(btnFollowing.textContent, 'Theo dõi');
  assert.equal(adapter.findConfirmUnfollowDialog(), null);

  // Phát hiện cảnh báo "Hãy thử lại sau" của Instagram
  const blockDialog = createFakeEl({
    tagName: 'DIV',
    attrs: { role: 'dialog', 'aria-modal': 'true' },
    textContent: 'Hãy thử lại sau. Chúng tôi hạn chế một số hoạt động nhất định để bảo vệ cộng đồng.'
  });
  body.appendChild(blockDialog);
  const securityCheck = adapter.hasSecurityOrActionBlock();
  assert.equal(securityCheck.blocked, true);
});
