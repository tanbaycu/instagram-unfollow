import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ENGINE_STATUS, SPEED_PRESETS } from '../src/constants/config.js';
import { createSettingsStore } from '../src/core/storage.js';
import { estimateRemainingText } from '../src/ui/panel.js';
import { PAGE_HIGHLIGHT_CSS, SHADOW_PANEL_CSS } from '../src/ui/styles.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

test('UI Instagram tuân thủ tuyệt đối chuẩn /minimalist-ui và mobile-native responsive', () => {
  const popupHtml = readProjectFile('src/popup/popup.html');
  const popupCss = readProjectFile('src/popup/popup.css');
  const popupJs = readProjectFile('src/popup/popup.js');
  const panelJs = readProjectFile('src/ui/panel.js');

  const allCss = `${SHADOW_PANEL_CSS}\n${PAGE_HIGHLIGHT_CSS}\n${popupCss}`;
  const allUiSources = `${allCss}\n${popupHtml}\n${popupJs}\n${panelJs}`;

  assert.doesNotMatch(allCss, /\b(Inter|Roboto|Open Sans)\b/i);
  assert.doesNotMatch(popupHtml, /family=(Inter|Roboto|Open\+Sans)/i);
  assert.doesNotMatch(allCss, /transition\s*:\s*all\b/i);
  assert.doesNotMatch(allCss, /transition\s*:[^;]*\b(width|height|top|left)\b/i);

  assert.match(SHADOW_PANEL_CSS, /#f7f6f3/i);
  assert.match(SHADOW_PANEL_CSS, /#eaeaea/i);
  assert.match(SHADOW_PANEL_CSS, /#111111/i);
  assert.match(SHADOW_PANEL_CSS, /100dvh/i);
  assert.match(SHADOW_PANEL_CSS, /overscroll-behavior:\s*contain/i);
  assert.match(SHADOW_PANEL_CSS, /touch-action:\s*manipulation/i);
  assert.match(SHADOW_PANEL_CSS, /@media\s*\(pointer:\s*coarse\)/i);
  assert.match(SHADOW_PANEL_CSS, /@media\s*\(prefers-reduced-motion:\s*no-preference\)/i);
  assert.match(SHADOW_PANEL_CSS, /@media\s*\(prefers-reduced-motion:\s*reduce\)/i);
  assert.equal(/\p{Extended_Pictographic}/u.test(allUiSources), false);
});

test('storage lưu bền vững Followers Snapshot và đồng bộ theme Sáng/Tối', async () => {
  const store = createSettingsStore();
  const saved = await store.saveFollowersSnapshot({
    ownerUsername: '@TanBayCu',
    usernames: ['HangXMy', 'paorthy', 'hangxmy'],
    expectedTotal: 1709
  });
  assert.equal(saved.ownerUsername, 'tanbaycu');
  assert.deepEqual(saved.usernames, ['hangxmy', 'paorthy']);
  assert.equal(saved.expectedTotal, 1709);

  const ui = await store.saveUiState({ theme: 'dark', minimized: true });
  assert.equal(ui.theme, 'dark');
  assert.equal(ui.minimized, true);

  const eta = estimateRemainingText({
    status: ENGINE_STATUS.UNFOLLOWING,
    stats: { followingExpected: 1028, scannedFollowing: 28, unfollowed: 15 },
    settings: SPEED_PRESETS.BALANCED
  });
  assert.match(eta, /^~\d+g/);
});
