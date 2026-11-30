/**
 * Stylesheet Shadow DOM chuẩn `/minimalist-ui` & `mobile-native` cho Instagram Safe Unfollow.
 *
 * Bảo đảm kỹ thuật:
 * - Warm Bone Monochrome (#F7F6F3 / #FFFFFF / #111111 / #EAEAEA) + Spot Pastels + Dark Mode.
 * - Không dùng font Inter, Roboto, Open Sans; không emoji; không transition: all; không animate layout.
 * - Giới hạn chiều cao theo 100dvh với vùng thân cuộn độc lập `overscroll-behavior: contain`.
 */

export const EDITORIAL_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=JetBrains+Mono:wght@400;500;600;700&display=swap';

export const PAGE_HIGHLIGHT_CSS = `
[data-ig-unfollow-state="active"] {
  outline: 1.5px solid #956400 !important;
  outline-offset: -1.5px !important;
  border-radius: 8px !important;
  background-color: rgba(251, 243, 219, 0.45) !important;
}

[data-ig-unfollow-state="unfollowed"] {
  background-color: rgba(247, 246, 243, 0.65) !important;
  border-radius: 8px !important;
  opacity: 0.76 !important;
}

[data-ig-unfollow-state="mutual"],
[data-ig-unfollow-state="whitelist"] {
  outline: 1px dashed #346538 !important;
  outline-offset: -1.5px !important;
  border-radius: 8px !important;
  background-color: rgba(237, 243, 236, 0.5) !important;
}

[data-ig-unfollow-state="error"] {
  outline: 1.5px solid #9f2f2d !important;
  outline-offset: -1.5px !important;
  border-radius: 8px !important;
  background-color: rgba(253, 235, 236, 0.55) !important;
}
`;

export const SHADOW_PANEL_CSS = `
:host {
  all: initial;
  --font-sans: 'Geist Sans', 'SF Pro Display', 'Switzer', 'Helvetica Neue', Arial, sans-serif;
  --font-serif: 'Instrument Serif', 'Newsreader', 'Playfair Display', Georgia, serif;
  --font-mono: 'JetBrains Mono', 'Geist Mono', 'SF Mono', Consolas, monospace;

  --ease-editorial: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);

  --bg: #f7f6f3;
  --surface: #ffffff;
  --surface-subtle: #f0efe9;
  --surface-hover: #faf9f6;
  --border: #eaeaea;
  --border-strong: #111111;
  --ink: #111111;
  --ink-body: #2f3437;
  --muted: #787774;
  --accent: #111111;
  --accent-ink: #ffffff;
  --accent-hover: #2f3437;
  --chrome-dot: #d9d8d2;

  --pastel-red-bg: #fdebec;
  --pastel-red-fg: #9f2f2d;
  --pastel-red-bd: #f5cfd1;
  --pastel-blue-bg: #e1f3fe;
  --pastel-blue-fg: #1f6c9f;
  --pastel-blue-bd: #bfe3fb;
  --pastel-green-bg: #edf3ec;
  --pastel-green-fg: #346538;
  --pastel-green-bd: #d1e3cf;
  --pastel-yellow-bg: #fbf3db;
  --pastel-yellow-fg: #956400;
  --pastel-yellow-bd: #f2dfa8;

  --shadow-diffuse: 0 2px 10px rgba(0, 0, 0, 0.04);
  --shadow-lift: 0 2px 8px rgba(0, 0, 0, 0.04);

  font-family: var(--font-sans);
  color: var(--ink-body);
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
  -webkit-tap-highlight-color: transparent;
}

.dock[data-theme="dark"] {
  --bg: #111110;
  --surface: #1b1b19;
  --surface-subtle: #252522;
  --surface-hover: #21211e;
  --border: #2e2e2a;
  --border-strong: #f3f2ee;
  --ink: #f3f2ee;
  --ink-body: #e5e4df;
  --muted: #a3a19a;
  --accent: #f3f2ee;
  --accent-ink: #111110;
  --accent-hover: #dedcd4;
  --chrome-dot: #3a3a35;

  --pastel-red-bg: rgba(248, 113, 113, 0.14);
  --pastel-red-fg: #fca5a5;
  --pastel-red-bd: rgba(248, 113, 113, 0.26);
  --pastel-blue-bg: rgba(56, 189, 248, 0.14);
  --pastel-blue-fg: #7dd3fc;
  --pastel-blue-bd: rgba(56, 189, 248, 0.26);
  --pastel-green-bg: rgba(74, 222, 128, 0.14);
  --pastel-green-fg: #7ae59d;
  --pastel-green-bd: rgba(74, 222, 128, 0.26);
  --pastel-yellow-bg: rgba(251, 191, 36, 0.14);
  --pastel-yellow-fg: #fcd34d;
  --pastel-yellow-bd: rgba(251, 191, 36, 0.26);

  --shadow-diffuse: 0 4px 18px rgba(0, 0, 0, 0.28);
  --shadow-lift: 0 2px 10px rgba(0, 0, 0, 0.24);
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

button,
input,
textarea {
  font-family: inherit;
}

.btn,
.chrome-btn,
.accordion-trigger,
.preset-btn,
.mini-bar,
.switch-row,
.text-action-btn {
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.dock {
  position: fixed;
  right: 20px;
  bottom: calc(20px + env(safe-area-inset-bottom, 0px));
  z-index: 2147483640;
  width: 352px;
  max-width: calc(100vw - 24px);
  color: var(--ink-body);
  opacity: 1;
  transform: translateY(0);
}

.dock.is-hidden {
  display: none;
}

.dock.is-minimized {
  width: auto;
}

.dock.is-minimized .window {
  display: none;
}

.window {
  position: relative;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--shadow-diffuse);
  max-height: calc(100vh - 32px);
  max-height: calc(100dvh - 32px);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: background-color 180ms ease, border-color 180ms ease;
}

.window-ambient {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(circle at 86% 8%, rgba(149, 100, 0, 0.035), transparent 52%);
}

.window-chrome {
  position: relative;
  z-index: 2;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 14px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}

.window-chrome:active {
  cursor: grabbing;
}

.chrome-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.chrome-dots {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-right: 2px;
  flex-shrink: 0;
}

.chrome-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 50%;
  background: var(--chrome-dot);
}

.brand-mark {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  background: var(--accent);
  color: var(--accent-ink);
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.brand-uri {
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.chrome-right {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2.5px 8px;
  border-radius: 9999px;
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  background: var(--surface-subtle);
  color: var(--muted);
  border: 1px solid var(--border);
}

.status-dot {
  width: 5.5px;
  height: 5.5px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.status-badge[data-state="SCANNING_FOLLOWERS"] {
  background: var(--pastel-blue-bg);
  color: var(--pastel-blue-fg);
  border-color: var(--pastel-blue-bd);
}

.status-badge[data-state="UNFOLLOWING"],
.status-badge[data-state="COMPLETED"] {
  background: var(--pastel-green-bg);
  color: var(--pastel-green-fg);
  border-color: var(--pastel-green-bd);
}

.status-badge[data-state="COOLDOWN"],
.status-badge[data-state="PAUSED"] {
  background: var(--pastel-yellow-bg);
  color: var(--pastel-yellow-fg);
  border-color: var(--pastel-yellow-bd);
}

.status-badge[data-state="ERROR"] {
  background: var(--pastel-red-bg);
  color: var(--pastel-red-fg);
  border-color: var(--pastel-red-bd);
}

.chrome-btn {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  padding: 0;
  transition: transform 140ms var(--ease-out), border-color 150ms ease, color 150ms ease, background-color 150ms ease;
}

.chrome-btn:active {
  transform: scale(0.96);
}

.chrome-btn svg {
  display: block;
}

.chrome-btn .is-hidden-icon {
  display: none;
}

.workspace {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 13px 15px;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.workspace::-webkit-scrollbar {
  width: 4px;
}

.workspace::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: 4px;
}

.editorial-head {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.protocol-tag {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 9999px;
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  background: var(--pastel-blue-bg);
  color: var(--pastel-blue-fg);
  border: 1px solid var(--pastel-blue-bd);
}

.target-meta {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.editorial-title {
  margin: 0;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 400;
  font-size: 24px;
  line-height: 1.08;
  letter-spacing: -0.025em;
  color: var(--ink);
}

/* Thanh quy trình 2 pha đặc thù của Instagram */
.pipeline {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}

.step-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 7px 9px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  transition: border-color 160ms ease, background-color 160ms ease;
}

.step-card[data-state="active"] {
  border-color: var(--border-strong);
  background: var(--surface-subtle);
}

.step-card[data-state="done"] {
  border-color: var(--pastel-green-bd);
  background: var(--pastel-green-bg);
}

.step-kicker {
  font-family: var(--font-mono);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--muted);
}

.step-card[data-state="done"] .step-kicker {
  color: var(--pastel-green-fg);
}

.step-label {
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bento-grid {
  display: grid;
  grid-template-columns: 1.24fr 1fr 1fr;
  gap: 8px;
}

.bento-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 10px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
  transition: box-shadow 200ms var(--ease-out), border-color 160ms ease;
}

.bento-kicker {
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bento-value-row {
  display: flex;
  align-items: baseline;
  gap: 4px;
}

.bento-value {
  font-family: var(--font-mono);
  font-size: 19px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}

.bento-sub {
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.bento-pill {
  align-self: flex-start;
  margin-top: 1px;
  padding: 1px 6px;
  border-radius: 9999px;
  font-family: var(--font-mono);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.bento-pill.is-green {
  background: var(--pastel-green-bg);
  color: var(--pastel-green-fg);
}

.bento-pill.is-blue {
  background: var(--pastel-blue-bg);
  color: var(--pastel-blue-fg);
}

.bento-pill.is-muted {
  background: var(--surface-subtle);
  color: var(--muted);
}

/* Thanh phân bổ phiên xếp chồng (flex-grow không transition) */
.breakdown {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 11px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.breakdown-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--muted);
}

.breakdown-rate {
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.stack-bar {
  display: flex;
  gap: 2px;
  height: 7px;
  border-radius: 2px;
  overflow: hidden;
  background: var(--surface-subtle);
}

.stack-seg {
  flex-basis: 0;
  flex-grow: 0;
  min-width: 0;
}

.stack-seg.is-unfollowed,
.legend-dot.is-unfollowed {
  background: var(--ink);
}

.stack-seg.is-mutual,
.legend-dot.is-mutual {
  background: var(--pastel-green-fg);
}

.stack-seg.is-skipped,
.legend-dot.is-skipped {
  background: var(--pastel-yellow-fg);
}

.stack-seg.is-rest,
.legend-dot.is-rest {
  background: var(--border);
}

.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 11px;
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--muted);
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend-item b {
  color: var(--ink);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  display: inline-block;
}

.status-console {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.console-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--muted);
}

.console-meta {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-message {
  font-size: 12px;
  line-height: 1.5;
  color: var(--ink-body);
  word-break: break-word;
}

.progress-track {
  position: relative;
  height: 4px;
  width: 100%;
  border-radius: 2px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  overflow: hidden;
}

.progress-fill {
  position: absolute;
  inset: 0;
  background: var(--ink);
  transform-origin: left center;
  transform: scaleX(var(--progress, 0));
  transition: transform 200ms var(--ease-out), background-color 180ms ease;
}

.progress-fill.is-cooldown {
  background: var(--pastel-yellow-fg);
}

.actions-row {
  display: flex;
  gap: 7px;
}

.btn {
  appearance: none;
  border-radius: 6px;
  min-height: 36px;
  padding: 0 12px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: transform 140ms var(--ease-out), background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}

.btn:active {
  transform: scale(0.98);
}

.btn-primary {
  flex: 1;
  background: var(--accent);
  color: var(--accent-ink);
  border: 1px solid var(--accent);
}

.btn-secondary {
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--border);
}

.btn-secondary.is-flex {
  flex: 1;
}

.btn-danger-soft {
  background: var(--pastel-red-bg);
  color: var(--pastel-red-fg);
  border: 1px solid var(--pastel-red-bd);
}

.accordions {
  border-top: 1px solid var(--border);
}

.accordion-item {
  border-bottom: 1px solid var(--border);
}

.accordion-trigger {
  width: 100%;
  appearance: none;
  background: transparent;
  border: none;
  padding: 9px 2px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  color: var(--ink);
  text-align: left;
  transition: color 150ms ease;
}

.accordion-left {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.accordion-title {
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ink);
  white-space: nowrap;
}

.accordion-tag {
  padding: 1.5px 6px;
  border-radius: 9999px;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  background: var(--surface-subtle);
  color: var(--muted);
  border: 1px solid var(--border);
  white-space: nowrap;
}

.accordion-sign {
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 600;
  line-height: 1;
  color: var(--muted);
  width: 16px;
  text-align: center;
  flex-shrink: 0;
}

.drawer {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition: grid-template-rows 240ms var(--ease-drawer), opacity 180ms ease;
}

.drawer[data-open="true"] {
  grid-template-rows: 1fr;
  opacity: 1;
}

.drawer-inner {
  overflow: hidden;
  min-height: 0;
}

.drawer-body {
  padding: 4px 0 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.preset-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
}

.preset-btn {
  appearance: none;
  text-align: left;
  padding: 8px 9px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink-body);
  cursor: pointer;
  transition: transform 140ms var(--ease-out), border-color 150ms ease, background-color 150ms ease;
}

.preset-btn:active {
  transform: scale(0.98);
}

.preset-btn.is-selected {
  border-color: var(--border-strong);
  background: var(--surface-subtle);
}

.preset-name {
  display: block;
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 700;
  color: var(--ink);
}

.preset-hint {
  display: block;
  font-size: 10px;
  color: var(--muted);
  margin-top: 2px;
  line-height: 1.35;
}

.custom-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 7px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.field.is-full {
  grid-column: 1 / -1;
}

.field label {
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--muted);
}

.field input,
.field textarea {
  width: 100%;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 11.5px;
  padding: 6px 8px;
  font-variant-numeric: tabular-nums;
  transition: border-color 150ms ease, background-color 150ms ease;
}

.field input::placeholder,
.field textarea::placeholder {
  color: var(--muted);
}

.field input:focus,
.field textarea:focus {
  border-color: var(--border-strong);
  outline: none;
}

.field textarea {
  resize: vertical;
  min-height: 46px;
  max-height: 90px;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11.5px;
  color: var(--ink-body);
  cursor: pointer;
  padding: 2px 0;
}

.switch-row input[type="checkbox"] {
  width: 15px;
  height: 15px;
  accent-color: var(--ink);
  cursor: pointer;
  flex-shrink: 0;
}

.cache-actions {
  display: flex;
  gap: 6px;
}

.cache-actions .btn {
  min-height: 30px;
  font-size: 9.5px;
  padding: 0 9px;
  flex: 1;
}

.log-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.log-hint {
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--muted);
}

.text-action-btn {
  appearance: none;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface);
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.05em;
  padding: 2px 6px;
  cursor: pointer;
  transition: transform 140ms var(--ease-out), border-color 150ms ease, color 150ms ease;
}

.text-action-btn:active {
  transform: scale(0.97);
}

.text-action-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  transform: none;
}

.log-list {
  max-height: 112px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 7px 9px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.log-list::-webkit-scrollbar {
  width: 4px;
}

.log-list::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: 4px;
}

.log-empty {
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--muted);
  text-align: center;
  padding: 10px 0;
}

.log-item {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
  line-height: 1.45;
  color: var(--ink-body);
}

.log-time {
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.log-chip {
  padding: 0.5px 5px;
  border-radius: 9999px;
  font-family: var(--font-mono);
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  flex-shrink: 0;
  background: var(--surface-subtle);
  color: var(--muted);
}

.log-item[data-type="success"] .log-chip {
  background: var(--pastel-red-bg);
  color: var(--pastel-red-fg);
}

.log-item[data-type="mutual"] .log-chip {
  background: var(--pastel-green-bg);
  color: var(--pastel-green-fg);
}

.log-item[data-type="warn"] .log-chip {
  background: var(--pastel-yellow-bg);
  color: var(--pastel-yellow-fg);
}

.log-item[data-type="error"] .log-chip {
  background: var(--pastel-red-bg);
  color: var(--pastel-red-fg);
}

.log-item[data-type="info"] .log-chip {
  background: var(--pastel-blue-bg);
  color: var(--pastel-blue-fg);
}

.log-msg {
  word-break: break-word;
}

.footer-bar {
  position: relative;
  z-index: 2;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 14px;
  background: var(--surface);
  border-top: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--muted);
}

.kbd-group {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}

.kbd {
  display: inline-block;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
}

.mini-bar {
  display: none;
  align-items: center;
  gap: 9px;
  max-width: calc(100vw - 24px);
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-diffuse);
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  margin-left: auto;
  transition: transform 140ms var(--ease-out), border-color 150ms ease, background-color 150ms ease;
}

.mini-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dock.is-minimized .mini-bar {
  display: inline-flex;
}

.mini-bar:active {
  transform: scale(0.98);
}

.mini-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--muted);
  flex-shrink: 0;
}

.mini-dot[data-state="SCANNING_FOLLOWERS"] {
  background: var(--pastel-blue-fg);
}

.mini-dot[data-state="UNFOLLOWING"],
.mini-dot[data-state="COMPLETED"] {
  background: var(--pastel-green-fg);
}

.mini-dot[data-state="COOLDOWN"],
.mini-dot[data-state="PAUSED"] {
  background: var(--pastel-yellow-fg);
}

.mini-dot[data-state="ERROR"] {
  background: var(--pastel-red-fg);
}

.mini-expand {
  color: var(--muted);
  font-size: 13px;
  line-height: 1;
  flex-shrink: 0;
}

.btn:focus-visible,
.chrome-btn:focus-visible,
.accordion-trigger:focus-visible,
.preset-btn:focus-visible,
.mini-bar:focus-visible,
.text-action-btn:focus-visible {
  outline: 2px solid var(--border-strong);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .btn-primary:hover {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
  }

  .btn-secondary:hover,
  .chrome-btn:hover,
  .preset-btn:hover,
  .mini-bar:hover,
  .text-action-btn:hover:not(:disabled) {
    border-color: var(--border-strong);
    background: var(--surface-hover);
    color: var(--ink);
  }

  .bento-card:hover {
    box-shadow: var(--shadow-lift);
    border-color: var(--border-strong);
  }
}

@media (pointer: coarse) {
  .field input,
  .field textarea {
    font-size: 16px;
  }

  .btn {
    min-height: 40px;
  }

  .chrome-btn {
    width: 30px;
    height: 30px;
  }
}

@media (max-width: 1140px) {
  .dock {
    width: 320px;
    right: 14px;
    bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  }
}

@media (max-height: 760px) {
  .window {
    max-height: calc(100vh - 20px);
    max-height: calc(100dvh - 20px);
  }

  .workspace {
    padding: 10px 13px;
    gap: 8px;
  }

  .editorial-title {
    font-size: 21px;
  }

  .bento-card {
    padding: 8px;
  }

  .bento-value {
    font-size: 17px;
  }

  .log-list {
    max-height: 86px;
  }
}

@media (max-width: 520px) {
  .dock {
    left: 10px;
    right: 10px;
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    width: auto;
    max-width: none;
  }

  .dock.is-minimized {
    left: auto;
    right: 10px;
  }

  .window {
    max-height: calc(82vh - env(safe-area-inset-bottom, 0px));
    max-height: calc(82dvh - env(safe-area-inset-bottom, 0px));
  }

  .window-chrome {
    cursor: default;
    padding: 9px 12px;
  }

  .chrome-dots,
  .kbd-group {
    display: none;
  }
}

@media (max-width: 350px) {
  .pipeline,
  .preset-grid,
  .custom-grid {
    grid-template-columns: 1fr;
  }

  .bento-value {
    font-size: 16px;
  }
}

@keyframes editorialReveal {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .dock {
    animation: editorialReveal 460ms var(--ease-editorial) both;
  }

  .bento-card {
    animation: editorialReveal 420ms var(--ease-editorial) both;
    animation-delay: calc(var(--index, 0) * 80ms);
  }
}

@media (prefers-reduced-motion: reduce) {
  .dock,
  .bento-card {
    animation: none !important;
  }

  .window,
  .chrome-btn,
  .bento-card,
  .step-card,
  .progress-fill,
  .btn,
  .drawer,
  .preset-btn,
  .mini-bar,
  .text-action-btn {
    transition-duration: 1ms !important;
  }
}
`;
