import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./u2-render.mjs";

// #691 AI 요약 패널의 PC 모양과 [다시 만들기]·「만드는 중」 안내(기준 #676 최종 시안, #688 팀장 결정).
// 먼저 정한 시나리오:
// - [다시 만들기]는 모든 폭에서 제목 줄 오른쪽의 테두리 단추 하나다. 760px 미만은 높이 44px·글자 13px, 그 이상은 높이 34px다.
// - 760px 이상에서만 「AI 해석」 표지, 항목 구분선, 출처 단추 색, 안내 상자, 제목 크기가 시안 값이다. 그 아래 폭의 규칙에는 이 값이 없다.
// - 요청 중에는 `disabled`가 아니라 `aria-disabled`로 막는다.
// - 「만드는 중」 안내만 `role="status"`이고 초점을 받을 수 있다(`tabIndex={-1}`). 다른 안내 한 줄에는 붙이지 않는다.
// - 실패 조건: 모바일 묶음에 PC 값이 섞임, 단추가 두 곳에 그려짐, 단추가 `disabled`로 꺼짐, 질의응답 답 자리에 알림 표시가 생김.
// 초점 이동·낭독·폭별 화면은 브라우저로 따로 확인한다(.tsx 패널은 서버 렌더링으로 처음 모양만 본다).

const css = readFileSync(new URL("../src/features/rag-answer/rag-answer.module.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const source = readFileSync(new URL("../src/features/rag-answer/base-summary-panel.tsx", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const mediaAt = css.indexOf("@media (min-width: 760px)");
const narrowCss = css.slice(0, mediaAt);
const wideCss = css.slice(mediaAt);

test("PC 모양 값은 760px 이상 묶음에만 있다(#691)", () => {
  assert.ok(mediaAt > 0);
  assert.equal(css.match(/@media/g)?.length, 1);
  assert.match(wideCss, /\.head \.heading \{[^}]*font-size: 18px;/);
  assert.match(wideCss, /\.items > li \{[^}]*border-top: 1px solid var\(--color-line\);/);
  assert.match(wideCss, /\.items > li:first-child \{[^}]*border-top: 0;/);
  assert.match(wideCss, /\.label \{[^}]*border-radius: 999px;[^}]*background: var\(--color-background\);/);
  assert.match(wideCss, /\.source \{[^}]*color: var\(--color-accent\);[^}]*font-weight: 600;/);
  assert.match(wideCss, /\.alertBox \{[^}]*border: 1px solid #e3c1bd;[^}]*background: var\(--color-danger-wash\);/);
  assert.match(wideCss, /\.alertWarn \{[^}]*background: #fbf5e4;[^}]*color: #746133;/);
  assert.doesNotMatch(narrowCss, /\.alertBox|\.alertWarn|18px|999px|#e3c1bd|#fbf5e4/);
});

test("[다시 만들기]는 모든 폭에서 제목 줄 오른쪽의 테두리 단추 하나다(#691)", () => {
  assert.match(narrowCss, /\.head \{[^}]*display: flex;[^}]*align-items: center;[^}]*justify-content: space-between;[^}]*gap: 12px;/);
  assert.match(narrowCss, /\.regenerate \{[^}]*min-height: 44px;[^}]*padding: 5px 12px;[^}]*border: 1px solid var\(--color-line-strong, #c8d3e2\);[^}]*border-radius: 7px;[^}]*background: var\(--color-surface\);[^}]*color: #1b2a48;[^}]*font-size: max\(13px, var\(--font-min\)\);[^}]*font-weight: 600;/);
  assert.match(wideCss, /\.regenerate \{\s*min-height: 34px;\s*\}/);
  // 요청 중 회색은 760px 이상에만 있다. 760px 미만은 요청 중에도 흰 단추 그대로다(2026-12-04 담당 결정).
  assert.match(wideCss, /\.regenerate\[aria-disabled="true"\] \{[^}]*background: #e8edf4;/);
  assert.doesNotMatch(narrowCss, /\.regenerate\[aria-disabled|#e8edf4/);
  assert.doesNotMatch(css, /regenerateHead|regenerateFoot/);
  assert.equal(source.match(/\{regenerateButton\}/g)?.length, 1);
  assert.match(source, /<h2 id="base-summary-heading"[^\n]*\n\s*\{regenerateButton\}\n\s*<\/div>/);
  assert.doesNotMatch(source, /base-summary-regenerate-button-narrow/);
});

test("요청 중 단추는 aria-disabled로 막고, 「만드는 중」 안내만 role=status다(#691)", () => {
  assert.match(source, /aria-disabled=\{regenerating\}/);
  assert.doesNotMatch(source, /\sdisabled=\{/);
  assert.match(source, /pending\s*\? <p ref=\{messageRef\} className=\{styles\.notice\} role="status" tabIndex=\{-1\} data-testid="base-summary-message">/);
  assert.match(source, /: <p className=\{styles\.notice\} data-testid="base-summary-message">/);
  assert.match(source, /focusMessage\.current = next\.view\.status === "PENDING";/);
});

test("처음 그린 패널은 제목 줄 안에 제목이 있고 단추는 없다(#691)", async () => {
  const { BaseSummaryPanel } = await load("features/rag-answer/base-summary-panel.tsx");
  const html = renderToStaticMarkup(createElement(BaseSummaryPanel, { publicationId: "p", showEvidence: () => {} }));
  assert.match(html, /<section[^>]*data-testid="base-summary-panel"><div class="head"><h2 id="base-summary-heading" class="heading">AI 요약<\/h2><\/div><p class="notice" role="status" data-testid="base-summary-loading">…<\/p><\/section>/);
  assert.doesNotMatch(html, /<button/);
});
