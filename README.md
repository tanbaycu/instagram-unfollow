# instagram-unfollow

Minimalist Manifest V3 browser extension that scans and caches your Instagram followers first, then gradually unfollows non-mutual accounts with two-step confirmation handling.

## How It Works

1. **Phase 01 — Scan & Cache Followers**: Opens `Người theo dõi` (`Followers`), scrolls until complete (stopping before `Gợi ý cho bạn` / `Suggested for you`), verifies completeness (>= 92% safety gate), and stores the follower list locally.
2. **Phase 02 — Filter & Unfollow**: Switches to `Đang theo dõi` (`Following`), skips every account present in the cached followers list or your `@username` whitelist, clicks `Đang theo dõi`, and confirms `Bỏ theo dõi` in the confirmation dialog.
3. **Account Protection**: Randomized delays, batch cooldowns, live rate and ETA, automatic pause on CAPTCHA or Instagram `"Hãy thử lại sau"` / `"Try Again Later"` notices.

## Quick Install

1. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
2. Click **Load unpacked** and select this folder (`c:\Users\ACER\Downloads\instagram-unfollow`).
3. Open your signed-in Instagram profile page and click **QUÉT FOLLOWER & BẮT ĐẦU** in the bottom-right dock.

## Shortcuts

- `Alt + S` — Start / Pause / Resume
- `Alt + U` — Minimize / Restore dock

## Development

Requires Node.js 20+ (zero external npm packages):

```bash
npm test
npm run build
```

## License

MIT
