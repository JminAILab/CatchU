import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./u2-render.mjs";

// PC 홈(760px 이상, 시안 2026-12-02 홈). 기대 결과의 근거: 시안 docs/design/2026-12-02-mobile-proposal/index.html의 홈(계정 → 지금 할 일 → 기능 미리보기 → 접어 두는 이용 방법)과
// 홈 README의 표시 규칙(#155). 배치·색은 브라우저에서 확인하고, 여기서는 상태별 글자·구조와 미리보기 재생 규칙을 본다.
const { HomePc, accountGitHubText } = await load("features/home/home-pc.tsx");
const { homeView } = await load("features/home/home-readiness.ts");
const { initialPreviewState, syncPreviews, togglePreview, previewButtonLabel } = await load("features/home/home-preview-playback.ts");
const { HOME_FOLD_STEPS, MEMBER_START_STEPS } = await load("features/start-guide/member-start-steps.ts");
const { routes } = await load("lib/routes.ts");

const ok = (data) => ({ kind: "success", status: 200, data });
const failed = { kind: "lookup-failed", status: 500, code: "INTERNAL_ERROR" };
const VIEWS = {
  loading: homeView({ state: "loading" }, null),
  failed: homeView(failed, null),
  off: homeView(ok({ github: "DISCONNECTED" }), null),
  reauth: homeView(ok({ github: "REAUTH_REQUIRED" }), null),
  repo: homeView(ok({ github: "CONNECTED", hasAcceptedAnalysisRepository: false }), null),
  ready: homeView(ok({ github: "CONNECTED", hasAcceptedAnalysisRepository: true }), null),
  blocked: homeView(ok({ github: "DISCONNECTED" }), "지금은 GitHub 연결을 시작할 수 없습니다."),
};
const render = (view) => renderToStaticMarkup(createElement(HomePc, { view, retry() {} }));
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("계정 줄은 조회 중·조회 실패를 미연결로 보이지 않는다", () => {
  assert.equal(accountGitHubText(VIEWS.loading), "GitHub 연결 상태 확인 중…");
  assert.equal(accountGitHubText(VIEWS.failed), "GitHub 연결 상태를 확인하지 못함");
  assert.equal(accountGitHubText(VIEWS.off), "GitHub 연결 안 됨");
  assert.equal(accountGitHubText(VIEWS.reauth), "GitHub 연결됨 · 다시 확인 필요");
  assert.equal(accountGitHubText(VIEWS.repo), "GitHub 연결됨");
  assert.equal(accountGitHubText(VIEWS.ready), "GitHub 연결됨");
});

test("지금 할 일은 상태 판정이 정한 상태 이름·제목·설명·다음 행동을 그대로 그린다", () => {
  for (const key of ["off", "reauth", "repo", "ready"]) {
    const view = VIEWS[key], html = render(view), plain = text(html);
    assert.ok(plain.includes(view.status), `${key} 상태 이름`);
    assert.ok(html.includes(`<h1 id="home-guide-title" tabindex="-1">${view.title}</h1>`), `${key} 제목`);
    if (view.description !== null) assert.ok(plain.includes(view.description), `${key} 설명`);
    assert.ok(html.includes(`<a href="${view.action.href}" class="btn btn-primary" data-home-main="action">${view.action.label}</a>`), `${key} 다음 행동`);
    assert.equal((html.match(/<h1/g) ?? []).length, 1);
  }
});

test("연결 단계는 단계가 있을 때만 보이고 현재 단계를 aria-current로 알린다", () => {
  assert.ok(render(VIEWS.off).includes('<li class="on" aria-current="step"><span class="step-n" aria-hidden="true">1</span>GitHub 연결</li>'));
  assert.ok(render(VIEWS.repo).includes('<li class="on" aria-current="step"><span class="step-n" aria-hidden="true">2</span>레포 연결</li>'));
  assert.ok(!render(VIEWS.ready).includes("연결 단계"));
});

test("조회 중은 진행 알림만, 조회 실패는 경고와 [다시 불러오기]만 보이고 연결 안내·이동 단추를 그리지 않는다", () => {
  const loading = render(VIEWS.loading), fail = render(VIEWS.failed);
  assert.ok(loading.includes('<div role="status"><h1 class="hcc-wait" id="home-guide-title">홈 준비 상태를 확인하고 있습니다.</h1></div>'));
  assert.ok(!loading.includes("btn-primary"));
  assert.ok(fail.includes('<div role="alert"><h1 id="home-guide-title">홈 준비 상태를 불러오지 못했습니다</h1><p class="home-text">다시 불러와 주세요.</p></div>'));
  assert.equal((fail.match(/btn-primary/g) ?? []).length, 1);
  assert.ok(text(fail).includes("다시 불러오기"));
  for (const html of [loading, fail]) assert.ok(!html.includes("연결 단계") && !text(html).includes("GitHub 미연결"));
});

test("시작할 수 없는 연결은 누를 수 없는 단추와 이유를 함께 보인다", () => {
  const html = render(VIEWS.blocked);
  assert.ok(html.includes('<button type="button" class="btn btn-primary" disabled="" aria-describedby="home-action-reason">프로필에서 GitHub 연결</button>'));
  assert.ok(html.includes('<p class="home-why" id="home-action-reason">지금은 GitHub 연결을 시작할 수 없습니다.</p>'));
});

test("기능 미리보기 세 구역과 접어 두는 여섯 단계는 조회 상태와 관계없이 그린다", () => {
  for (const [key, view] of Object.entries(VIEWS)) {
    const html = render(view), plain = text(html);
    for (const title of ["캐치카드 정리", "텍스트·PDF 자료 준비", "프리셋·발행"]) assert.ok(plain.includes(title), `${key} ${title}`);
    for (const [go, href] of [["내 자산으로 가기", routes.assets], ["자료 준비하기", routes.materials], ["프리셋으로 가기", routes.presets]]) {
      assert.ok(html.includes(`<a href="${href}" class="btn btn-line">${go}</a>`), `${key} ${go}`);
    }
    assert.equal((html.match(/<figure /g) ?? []).length, 6);
    assert.ok(html.includes('<details class="hcc-fold" data-testid="home-fold"><summary>'), `${key} 접힌 안내`);
    assert.ok(!html.includes("<details open"), "처음에는 접혀 있다");
    const fold = html.slice(html.indexOf("<details"), html.indexOf("</details>"));
    assert.deepEqual([...fold.matchAll(/<span class="hcc-t">([^<]+)<\/span><a href="([^"]+)" class="btn-link">([^<]+)<\/a>/g)].map((m) => [m[1], m[2], m[3]]),
      HOME_FOLD_STEPS.map((step) => [step.title, step.link.href, step.link.label]));
    assert.ok(fold.includes(`<a href="${routes.profileClaude}" class="btn-link">Claude 연결</a>`));
    assert.ok(plain.includes("결과 확인과 공개 선택은 별도입니다."));
  }
});

test("접어 두는 여섯 단계는 앞의 다섯이 시작 안내와 같고 마지막은 발행본으로 간다", () => {
  assert.deepEqual(HOME_FOLD_STEPS.slice(0, 5), MEMBER_START_STEPS.slice(0, 5));
  assert.deepEqual(HOME_FOLD_STEPS[5], { id: "publish", title: "발행", link: { label: "발행본", href: routes.publications } });
});

test("미리보기 그림은 낭독·조작에서 빠지고, 재생 단추는 핵심 미리보기 셋에만 있으며 이름을 읽어 준다", () => {
  const html = render(VIEWS.ready);
  assert.equal((html.match(/<div class="hd-stage[^"]*" aria-hidden="true" inert="">/g) ?? []).length, 6);
  assert.deepEqual([...html.matchAll(/<button type="button" class="hd-play" aria-label="([^"]+)">/g)].map((m) => m[1]),
    ["「폴더와 포스트잇」 미리보기 재생", "「텍스트 자료」 미리보기 재생", "「자료 선택에서 발행까지」 미리보기 재생"]);
  assert.ok(!text(html).includes("Catch"), "결과물 이름은 캐치카드로 쓴다");
  assert.ok(!text(html).includes("연결 관리"), "없어진 「연결 관리」 창을 가리키지 않는다");
});

const IDS = ["a", "b", "c"];
test("미리보기는 절반 이상 보이는 것 가운데 가장 많이 보이는 하나만 스스로 움직인다", () => {
  let state = syncPreviews(IDS, initialPreviewState(IDS), { a: 0.9, b: 0.6, c: 0 }, false);
  assert.deepEqual(state.modes, { a: "play", b: "idle", c: "idle" });
  state = syncPreviews(IDS, state, { a: 0.6, b: 0.7, c: 0 }, false);
  assert.equal(state.modes.a, "play", "차이가 작으면 움직이던 것을 바꾸지 않는다");
  state = syncPreviews(IDS, state, { a: 0.3, b: 0.9, c: 0 }, false);
  assert.deepEqual(state.modes, { a: "idle", b: "play", c: "idle" });
  assert.deepEqual(syncPreviews(IDS, initialPreviewState(IDS), { a: 0.4, b: 0.4, c: 0.4 }, false).modes, { a: "idle", b: "idle", c: "idle" });
});

test("움직임 줄이기에서는 스스로 움직이지 않고, 누른 미리보기만 움직이다가 화면 밖으로 나가면 멈춘다", () => {
  const seen = { a: 1, b: 0.8, c: 0 };
  let state = syncPreviews(IDS, initialPreviewState(IDS), seen, true);
  assert.deepEqual(state.modes, { a: "idle", b: "idle", c: "idle" });
  state = togglePreview(IDS, state, "b", seen, true);
  assert.deepEqual(state.modes, { a: "idle", b: "play", c: "idle" });
  state = syncPreviews(IDS, state, { a: 1, b: 0, c: 0 }, true);
  assert.deepEqual(state.modes, { a: "idle", b: "idle", c: "idle" });
});

test("사람이 누른 일시정지는 화면 밖으로 나갔다 와도, 다른 미리보기를 재생해도 [이어서 재생]까지 그대로다", () => {
  const seen = { a: 1, b: 0.8, c: 0 };
  let state = syncPreviews(IDS, initialPreviewState(IDS), seen, false);
  state = togglePreview(IDS, state, "a", seen, false);
  assert.equal(state.modes.a, "paused");
  state = syncPreviews(IDS, state, { a: 0, b: 1, c: 0 }, false);
  assert.deepEqual(state.modes, { a: "paused", b: "play", c: "idle" });
  state = togglePreview(IDS, state, "a", { a: 1, b: 1, c: 0 }, false);
  assert.deepEqual(state.modes, { a: "play", b: "idle", c: "idle" }, "누른 미리보기가 움직이고 나머지는 멈춘다");
  assert.equal(previewButtonLabel("텍스트 자료", "play"), "「텍스트 자료」 미리보기 일시정지");
  assert.equal(previewButtonLabel("텍스트 자료", "paused"), "「텍스트 자료」 미리보기 이어서 재생");
});

test("홈은 760px 이상에서만 PC 화면을 그리고, 좁은 화면은 기존 홈과 시작 안내를 그대로 둔다", () => {
  const source = readFileSync(new URL("../src/features/home/home-member-page.tsx", import.meta.url), "utf8");
  assert.ok(source.includes("const pc = usePcLayout();") && source.includes("if (pc) return <HomePc view={view} retry={retry} />;"));
  assert.ok(source.indexOf("if (pc) return") < source.indexOf("<MemberStartGuide />"));
  const css = readFileSync(new URL("../src/features/home/home-pc.module.css", import.meta.url), "utf8");
  assert.ok(!/max-width:\s*(759|420)/.test(css), "PC 전용 파일에 좁은 화면 규칙을 두지 않는다");
  assert.ok(css.includes(".home :global(.btn[disabled])"), "누를 수 없는 주 단추는 회색으로 보인다(시안의 .btn[disabled])");
  // 탭이 가려지면 use-home-previews가 .home 자체에 hd-hold를 붙인다. 자손 선택자로 쓰면 멈추지 않는다.
  assert.ok(css.includes(".home:global(.hd-hold) :global(.hd-demo [data-a])") && !css.includes(".home :global(.hd-hold "));
  for (const line of css.split(/\r?\n/)) if (/^[.#:a-z]/.test(line)) assert.ok(line.startsWith(".home"), `.home 밖 규칙: ${line}`);
});

test("재조회 뒤 초점은 사람이 옮긴 자리를 빼앗지 않고, 폭이 바뀌면 주 단추·[다시 불러오기]의 초점을 이어 준다", () => {
  // 동작은 브라우저에서 확인한다(초점은 서버 그리기로 볼 수 없다). 여기서는 두 화면이 같은 표시를 달고 있는지와 조건이 남아 있는지 본다.
  const pc = readFileSync(new URL("../src/features/home/home-pc.tsx", import.meta.url), "utf8");
  assert.ok(pc.includes("active !== document.body && !section.current?.contains(active)"), "다른 곳으로 옮긴 초점은 그대로 둔다");
  assert.ok(render(VIEWS.failed).includes('data-home-main="retry"') && render(VIEWS.off).includes('data-home-main="action"'));
  const narrow = readFileSync(new URL("../src/features/home/home-member-page.tsx", import.meta.url), "utf8");
  assert.ok(narrow.includes("useCarryMainFocus(pc);") && narrow.includes('data-home-main="retry"') && narrow.includes('data-home-main="action"'));
});
