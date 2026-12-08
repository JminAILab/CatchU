import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./u2-render.mjs";

// 비로그인 서비스 소개(`/`). 2026-11-24에 확정한 디자인(60번 검토본)을 옮긴 화면의 연결과 재생 계산을 본다.
// 기대(src/features/landing/README.md 「지키는 것」「재생 규칙」):
//   - 다른 화면으로 가는 버튼은 [Google로 시작하기] 두 곳뿐이고 /login으로만 간다. 개인정보 처리방침은 /privacy 한 곳.
//   - 시연 속 버튼·입력은 그림이다. 시연 안에 링크·버튼·입력 요소가 없다. 「가상 예시」「합성 시연」 안내가 남아 있다.
//   - 검토용 요소(판본 번호, 검토 띠, 검증 패널, 푸터의 검토용 메모)가 없다. 없는 메뉴는 링크가 아니다.
//   - 대표 시연은 3회 뒤 요약, 화면 밖·비활성 탭·등장 전에는 시계가 서고, 동작 줄이기는 처음부터 요약이다.
//   - 스크롤 단계의 진행 시간은 원래 시간표의 정해진 구간으로만 옮겨진다.
// 실패 조건: 로그인·개인정보 링크가 없거나 다른 주소로 감, 시연 안에 누를 수 있는 요소가 생김, 검토용 문구가 남음,
//   3회 전에 요약으로 바뀌거나 3회 뒤에도 계속 돎, 안 보이는 동안 시간이 흐름.
// 화면 배치·실제 재생·다른 탭 정지는 브라우저에서 확인한다(README 「검사」).
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/image") return { url: new URL("./next-image-stub.mjs", import.meta.url).href, shortCircuit: true, format: "module" };
    return nextResolve(specifier, context);
  },
});

const { LandingPage } = await load("features/landing/landing-page.tsx");
const { DemoClock } = await load("features/landing/playback/demo-clock.ts");
const { demoConfig, HERO_REPEATS } = await load("features/landing/playback/demo-config.ts");
const { flattenActions, samplePointer } = await load("features/landing/playback/pointer-path.ts");
const { mapStep, mobileBands, reducedPick } = await load("features/landing/playback/story-controller.ts");
const { recipientBands, readableRect } = await load("features/landing/playback/recipient-controller.ts");
const { planFit, viewportGutter } = await load("features/landing/playback/viewport-fit.ts");
const { endingHolds } = await load("features/landing/playback/ending-pin.ts");
const { routes } = await load("lib/routes.ts");
const { STATUS_LABEL, NOT_ANALYZED_LABEL } = await load("features/repository-management/repository-status.ts");
const { TEXT: requestText } = await load("features/analysis-request/analysis-request-store.ts");

const html = renderToStaticMarkup(createElement(LandingPage));
const plainText = (markup) => markup.replace(/<[^>]+>/g, "");
const hrefs = [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((match) => match[1]);
/** data-player 시연 구간들의 마크업 */
const demos = [...html.matchAll(/<section[^>]*data-player="[^"]*"[^>]*>.*?<\/section>/gs)].map((match) => match[0]);

test("첫 화면 표식과 구간 순서가 있다", () => {
  assert.equal(html.split('id="landing-title"').length - 1, 1, "실행 확인과 이미지 검사가 찾는 표식");
  assert.match(html, /<h1 id="landing-title">/);
  const order = ["site-header", 'id="top"', 'id="hero-demo"', 'id="catch-examples"', 'id="story"', 'id="recipient"', 'id="ending"', "<footer"].map((mark) => html.indexOf(mark));
  assert.ok(order.every((at) => at >= 0), "구간이 빠졌다");
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "구간 순서가 바뀌었다");
  assert.equal(demos.length, 6, "대표·기능 1~4·면접관 시연");
});

test("다른 화면으로 가는 링크는 로그인 두 곳과 개인정보 처리방침 한 곳뿐이다", () => {
  assert.equal(routes.login, "/login");
  assert.deepEqual(hrefs.filter((href) => href === routes.login).length, 2);
  const startLinks = [...html.matchAll(/<a ([^>]*)>(.*?)<\/a>/gs)].filter((match) => plainText(match[2]).includes("Google로 시작하기"));
  assert.equal(startLinks.length, 2, "[Google로 시작하기] 두 곳");
  for (const [, attributes] of startLinks) assert.ok(attributes.includes(`href="${routes.login}"`) && attributes.includes('class="cta"'));
  assert.deepEqual(hrefs.filter((href) => href === routes.privacy).length, 1);
  const allowed = new Set([routes.login, routes.privacy, "#top", "#hero-demo", "#catch-examples", "#evidence", "mailto:catchu@googlegroups.com"]);
  assert.deepEqual(hrefs.filter((href) => !allowed.has(href)), [], "정하지 않은 곳으로 가는 링크");
  assert.ok(!hrefs.some((href) => /^https?:/.test(href)), "바깥 주소로 가는 링크가 없다");
});

test("페이지 안 이동 링크의 목적지가 모두 있다", () => {
  for (const href of hrefs.filter((value) => value.startsWith("#"))) {
    assert.equal(html.split(`id="${href.slice(1)}"`).length - 1, 1, `${href}의 목적지`);
  }
});

test("시연 속 버튼·입력은 그림이다: 시연 안에 링크·버튼·입력·폼이 없다", () => {
  for (const demo of demos) {
    assert.ok(!/<(a|button|input|textarea|select|form)[\s>]/.test(demo), "시연 안에 누를 수 있는 요소가 있다");
    assert.ok(!/\son[a-z]+=/.test(demo), "시연 안에 이벤트 속성이 있다");
  }
  // 화면 전체에서 버튼은 카드 줄 일시정지 1개와 기능 바로가기 4개뿐이다.
  assert.equal(html.split("<button").length - 1, 5);
  assert.equal(html.split('class="feature-jump42"').length - 1, 4);
});

test("가상 예시·합성 시연 안내가 남아 있다", () => {
  const text = plainText(html);
  assert.equal(text.split("이해를 돕기 위한 가상 예시입니다").length - 1, 1);
  for (const removed of ["자동 시연 · 가상 예시", "3회 후 마지막 화면 유지", "가상 예시 ·", "링크를 받은 사람의 화면"]) assert.ok(!text.includes(removed));
  assert.ok(text.includes("공유한 링크는 면접관에게 이렇게 보입니다."));
  assert.ok(text.includes("자료를 읽고 질문하면 AI가 공유된 자료로 답합니다."));
  assert.equal(text.split("https://catchu.dev/s/[예시 토큰]").length - 1, 3, "예시 주소는 토큰 자리가 글자로 적힌 가짜 주소다");
});

test("검토용 요소가 없고, 아직 없는 메뉴는 링크가 아니다", () => {
  const text = plainText(html);
  for (const gone of ["로컬 시연 검토", "로컬 검토", "검토용", "검증 전용", "모션 감소 미리보기", "로컬 시안에서는 연결하지 않음"]) assert.ok(!text.includes(gone) && !html.includes(gone), `${gone}이 남아 있다`);
  for (const gone of ["review-ribbon", "inspection14", "status-note", "local-cta", "reduce14"]) assert.ok(!html.includes(gone), `${gone}이 남아 있다`);
  for (const planned of ["팀 소개", "이용 가이드", "자주 묻는 질문", "이용약관"]) assert.ok(!html.includes(planned), `${planned}은 제공 전 메뉴다`);
});

test("확정 문구: 제목·기능 제목·면접관·마지막 안내", () => {
  const text = plainText(html);
  for (const kept of [
    "GitHub의 작업 기록을,",
    "내 경험을 설명하는 근거근거로.", // 「근거」는 칠해지는 글자를 한 번 더 겹쳐 둔다(뒤의 것은 보조기기에서 숨김).
    "직접 확인한 것만 선택해 면접관에게 링크로 공유합니다.",
    // 첫머리 부제와 정의(#677 팀장 결정). 정의는 넓은 화면(줄바꿈 있음)과 좁은 화면 두 판을 함께 그린다.
    "GitHub 저장소를 분석해 캐치카드를 만들고, 직접 확인한 것만 선택해 면접관에게 링크로 공유합니다.",
    "CatchU가 작업 기록에서 한 일과 그 근거를 캐치해, 작업마다 캐치카드 한 장으로 보여줍니다.",
    "CatchU가 작업마다 한 일과 근거를 캐치해 캐치카드로 보여줍니다.",
    "경험의 시작은,내 작업 기록.",
    "캐치카드의 내용을,근거와 함께 확인.",
    "확인한 캐치카드만,내가 선택해 공개.",
    "공개한 캐치카드를,링크로.",
    "면접관에게 이렇게 보입니다.",
    "나를 설명할 차례.",
    "Google 계정으로 시작한 뒤, 분석할 GitHub 계정을 연결합니다.",
  ]) assert.ok(text.includes(kept), `${kept} 없음`);
  assert.match(html, /<span class="title-white33" aria-hidden="true">근거<\/span>/);
});

// 푸터의 「캐치카드란?」은 기능 2(근거 확인)를 가리킨다. 고정 배치에서는 제어 코드가 이 링크를 바로가기처럼 옮기고
// (story-controller.ts는 목적지가 기능 article의 id인 페이지 안 링크만 맡는다), 스크립트가 꺼지면 브라우저가 그대로 옮긴다.
// 실패 조건: 링크가 기능 article이 아닌 곳을 가리켜 고정 배치에서 다시 움직이지 않게 됨. 실제 이동은 브라우저에서 확인한다.
test("푸터의 「Catch란?」 링크는 기능 article의 id를 가리킨다", () => {
  const footer = html.match(/<footer.*<\/footer>/s)?.[0] ?? "";
  assert.match(footer, /<a href="#evidence">캐치카드란\?<\/a>/);
  assert.match(html, /<article class="feature" id="evidence">/);
});

// 스크립트가 꺼진 화면: 기능 1~4는 설명과 결과 화면(.summary14)을 차례로 보인다(README 「재생 규칙」 마지막 항목).
// 실패 조건: 결과 화면이 없는 기능이 생김, 정적 배치 규칙이 사라짐, 그 규칙이 스크립트가 켜진 화면(고정 배치)에도 걸림.
// 실제로 보이는지는 브라우저에서 스크립트를 끄고 확인한다.
test("스크립트가 꺼진 화면: 기능 네 개에 설명과 결과 화면이 있고, 정적 배치 규칙은 그 경우에만 걸린다", () => {
  const story = html.match(/<section[^>]*id="story".*?<\/section>\s*<section[^>]*id="recipient"/s)?.[0] ?? "";
  const features = story.split(/<article /).slice(1);
  assert.equal(features.length, 4);
  for (const feature of features) {
    assert.match(feature, /<h2>/);
    assert.match(feature, /class="copy-paragraph21 desktop-copy39"/);
    assert.match(feature, /class="copy-paragraph21 mobile-copy39"/);
    const summary = feature.split('class="summary14"')[1] ?? "";
    assert.match(summary, /class="app-window[ "]/, "결과 화면이 없다");
    assert.ok(plainText(summary).length > 0, "정적 결과 화면의 내용이 없다");
  }

  // 작업 사본의 줄바꿈이 CRLF여도(Windows, core.autocrlf=true) 같은 규칙을 찾도록 LF로 맞춘 뒤 본다.
  const css = readFileSync(new URL("../src/features/landing/landing.module.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const block = css.match(/@media \(scripting: none\) \{\n(.*?)\n\}\n/s)?.[1] ?? "";
  assert.match(block, /#story:not\(\[data-layout\]\) \.story-stack36>\.feature\) \{\s*display: grid !important;/);
  assert.match(block, /#story:not\(\[data-layout\]\) \.scroll-demo36 \.summary14\) \{\s*display: grid !important;/);
  const selectors = [...block.matchAll(/^\s*(\.page[^{]*)\{/gm)].map((match) => match[1]);
  assert.ok(selectors.length > 0);
  for (const selector of selectors) assert.match(selector, /#story:not\(\[data-layout\]\)/, `고정 배치에도 걸리는 선택자: ${selector}`);
  assert.match(css, /#story\[data-layout="static"\] \.story-stack36>\.feature\) \{\s*display: grid !important;/);
});

// 고정 배치의 낭독 순서(#641): 지금 기능이 아닌 것도 제목·설명은 보조기기에 남아, 위에서부터 읽으면 기능 1→2→3→4 다음에 면접관 구간이 온다.
// 실패 조건: 기능 순서가 바뀜, 지금 기능이 아닌 것을 다시 display: none·hidden·aria-hidden·inert로 보조기기에서 뺌,
//   낭독용 규칙이 정적 배치나 크기 재는 동안에도 걸림, 지금 기능이 아닌 것의 시연 그림이 낭독에 섞임.
// 실제 낭독은 브라우저의 접근성 트리와 화면 낭독기로 확인한다.
test("낭독 순서: 고정 배치에서 지금 기능이 아닌 것도 제목과 설명은 보조기기에 남는다", () => {
  const ids = [...html.matchAll(/<article class="feature" id="([^"]+)">/g)].map((match) => match[1]);
  assert.deepEqual(ids, ["records", "evidence", "explanation", "sharing"]);
  assert.ok(html.indexOf('id="sharing"') < html.indexOf('id="recipient"'));

  const css = readFileSync(new URL("../src/features/landing/landing.module.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const inactive = '#story[data-layout="pinned"]:not([data-sizing37="true"]) .story-stack36>.feature:not(.active36)';
  const rule = (selector) => css.split(`.page :global(${selector}) {\n`)[1]?.split("\n}")[0] ?? "";
  const shown = rule(inactive);
  assert.match(shown, /display: block !important;/);
  assert.match(shown, /visibility: visible;/);
  assert.match(shown, /position: absolute;/);
  assert.match(shown, /width: 1px;\s*height: 1px;/);
  assert.match(shown, /clip-path: inset\(50%\);/);
  assert.match(rule(`${inactive} .feature-visual`), /display: none !important;/);
  assert.match(rule(`${inactive} .caption14`), /display: none !important;/);

  const controller = readFileSync(new URL("../src/features/landing/playback/story-controller.ts", import.meta.url), "utf8");
  assert.doesNotMatch(controller, /feature\.(hidden|inert)\s*=/);
  assert.doesNotMatch(controller, /feature\.setAttribute\("aria-hidden"/);
});

// #680: 메모지 구역은 흰 배경, 기능 구역은 파란 배경이다. 두 초점 테두리 모두 배경과 3:1 이상 구분되어야 한다.
test("초점 테두리: 예시 카드와 기능 구역의 배경에서 3:1 이상 구분된다", () => {
  const css = readFileSync(new URL("../src/features/landing/landing.module.css", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const rule = (selector) => css.split(`.page :global(${selector}) {\n`)[1]?.split("\n}")[0] ?? "";
  const luminance = (hex) => {
    const rgb = hex.length === 3 ? [...hex].map(c => c + c).join("") : hex;
    const linear = rgb.match(/../g).map(c => parseInt(c, 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
  };
  const pause = rule(".examples36 .catch-gallery-pause34:focus-visible");
  const focusColor = pause.match(/outline: [23]px solid #([a-f0-9]+);/i)?.[1];
  const background = rule(".examples36").match(/background: #([a-f0-9]+);/i)?.[1];
  assert.ok(focusColor && background, "배경과 초점 색이 명시되어야 한다");
  const values = [luminance(focusColor), luminance(background)].sort((a, b) => b - a);
  assert.ok((values[0] + .05) / (values[1] + .05) >= 3, "초점 대비가 3:1 미만이다");
  assert.match(pause, /outline-offset: 3px;/);
  assert.match(rule("#story .feature-jump42:focus-visible"), /outline: 2px solid #FFD77E;/);
});

test("대표 시연 시계: 보일 때만 흐르고 3회 뒤 요약으로 바뀌어 멈춘다", () => {
  const { durations } = demoConfig.hero;
  const total = durations.reduce((a, b) => a + b, 0);
  assert.equal(total, 51600);
  assert.equal(HERO_REPEATS, 3);
  const clock = new DemoClock(durations);
  clock.advance(5000);
  assert.equal(clock.elapsed, 0, "화면에 들어오기 전에는 흐르지 않는다");
  clock.inView = true;
  clock.advance(5000);
  assert.equal(clock.elapsed, 0, "등장이 끝나기 전에는 흐르지 않는다");
  assert.equal(clock.snapshot().state, "entering");
  clock.ready = true;
  clock.advance(7000);
  assert.deepEqual([clock.snapshot().state, clock.snapshot().scene, clock.snapshot().local, clock.snapshot().summary], ["playing", 1, 1000, false]);
  clock.visible = false;
  clock.advance(60000);
  assert.equal(clock.elapsed, 7000, "다른 탭에서는 흐르지 않는다");
  assert.equal(clock.snapshot().state, "tab-hidden");
  clock.visible = true;
  clock.inView = false;
  clock.advance(60000);
  assert.equal(clock.elapsed, 7000, "화면 밖에서는 흐르지 않는다");
  assert.equal(clock.snapshot().state, "offscreen");
  clock.inView = true;
  clock.advance(total * 2 - 7000 + 1);
  assert.deepEqual([clock.snapshot().completed, clock.snapshot().summary], [2, false], "2회를 돌아도 아직 요약이 아니다");
  clock.advance(total * 5);
  assert.equal(clock.elapsed, total * 3, "3회에서 멈춘다");
  assert.deepEqual([clock.done, clock.running, clock.snapshot().state, clock.snapshot().summary, clock.snapshot().completed], [true, false, "complete", true, 3]);
  clock.inView = false;
  clock.visible = false;
  assert.equal(clock.snapshot().summary, true, "화면 밖·다른 탭에 다녀와도 완료 상태가 남는다");
});

test("대표 시연 시계: 동작 줄이기와 재생 불가는 처음부터 요약이다", () => {
  const reduced = new DemoClock(demoConfig.hero.durations);
  Object.assign(reduced, { inView: true, ready: true, reduced: true });
  reduced.advance(1000);
  assert.deepEqual([reduced.elapsed, reduced.snapshot().state, reduced.snapshot().summary], [0, "reduced", true]);
  const failed = new DemoClock(demoConfig.hero.durations);
  Object.assign(failed, { inView: true, ready: true, failed: true });
  assert.deepEqual([failed.running, failed.snapshot().state, failed.snapshot().summary], [false, "fallback", true]);
});

test("시간표: 모든 포인터 동작이 자기 장면 길이 안에 있고 순서가 맞다", () => {
  for (const [key, config] of Object.entries(demoConfig)) {
    assert.equal(config.durations.length, config.captions.length, `${key} 자막 수`);
    assert.equal(config.durations.length, config.actions.length, `${key} 동작 수`);
    config.actions.forEach((actions, scene) => {
      let previousEnd = 0;
      for (const action of actions) {
        assert.ok(action.start < action.arrive && action.arrive <= action.end && action.end <= config.durations[scene], `${key} ${scene} ${action.target}`);
        if (action.click !== null) assert.ok(action.arrive <= action.click && action.click <= action.end, `${key} ${scene} ${action.target} 클릭`);
        assert.ok(action.start >= previousEnd, `${key} ${scene} ${action.target} 겹침`);
        previousEnd = action.end;
      }
    });
  }
});

test("포인터 경로: 도착 전에는 움직이고, 클릭 뒤 사라지며, 다른 장면에서는 없다", () => {
  const actions = flattenActions(demoConfig.hero);
  const offset = demoConfig.hero.durations[0];
  const points = { "1:0": { x: 100, y: 50 }, "1:1": { x: 300, y: 200 } };
  const initial = { x: 0, y: 0 };
  assert.equal(samplePointer(actions, 500, 0, points, initial), null, "첫 장면에는 동작이 없다");
  const moving = samplePointer(actions, offset + 1550, 1, points, initial);
  assert.equal(moving.phase, "moving");
  assert.ok(moving.x > 0 && moving.x < 100);
  const arrived = samplePointer(actions, offset + 2000, 1, points, initial);
  assert.deepEqual([arrived.x, arrived.y, arrived.phase, arrived.clicked, arrived.aim], [100, 50, "dwell", false, true]);
  const clicked = samplePointer(actions, offset + 2450, 1, points, initial);
  assert.deepEqual([clicked.phase, clicked.clicked, clicked.pressed], ["click", true, true]);
  const second = samplePointer(actions, offset + 5350, 1, points, initial);
  assert.equal(second.action.target, "consent-request");
  assert.ok(second.x > 100 && second.x < 300, "같은 장면의 앞 동작 자리에서 이어 움직인다");
  assert.equal(samplePointer(actions, offset + 6900, 1, points, initial), null, "마지막 동작이 끝나면 사라진다");
  assert.equal(samplePointer(actions, offset + 2000, 2, points, initial), null, "다른 장면에서는 그리지 않는다");
});

// #687: 기능 1과 대표 시연의 둘째·셋째 장면은 내 자산 「저장소 관리」의 흐름을 그린다(README 「근거」).
//   「등록된 저장소」 행의 [분석 요청] → 그 단추가 연 동의 모달의 [동의하고 분석 요청] → 같은 행의 분석 상태와 [캐치카드 보기].
// 기대: 저장소를 고르는 단계가 없다. 포인터는 범위에 적은 단추를 그 순서로 누르고, 누를 때 그 단추가 보인다. 그린 글자는 앱 글자와 같다.
// 실패 조건: 라디오·선택 결과가 다시 생김, 모달이 [분석 요청]을 누르기 전에 열림, 상태·[캐치카드 보기]가 요청한 행 밖에 그려짐,
//   앱 문구가 바뀌었는데 시연이 옛 글자로 남음, 자막·단계 설명이 옛 순서(선택 → 분석하기)를 말함, 장면 수·반복·13단계가 바뀜.
// 잘림·겹침과 동작 줄이기의 결과 화면은 브라우저에서 확인한다(README 「검사」).
const demoMarkup = (key) => demos.find((demo) => demo.includes(`data-player="${key}"`)) ?? "";
const frameMarkup = (key, scene) => demoMarkup(key).split(/<div aria-hidden="true" class="frame14[^"]*" data-scene="/).find((part) => part.startsWith(`${scene}"`)) ?? "";
/** 저장소 장면: [요청 장면, 상태 장면] */
const repositoryScenes = { hero: [frameMarkup("hero", 1), frameMarkup("hero", 2)], records: [frameMarkup("records", 0), frameMarkup("records", 1)] };
const repositoryActions = { hero: demoConfig.hero.actions.slice(1, 3), records: demoConfig.records.actions.slice(0, 2) };
const openTag = (markup, target) => markup.match(new RegExp(`<[a-z0-9]+ [^>]*data-target="${target}"[^>]*>`))?.[0] ?? "";
const timeOf = (tag, name) => Number(tag.match(new RegExp(` ${name}="(\\d+)"`))?.[1] ?? Number.NaN);
const rowMarkup = (frame) => frame.match(/<div class="rm-row">(.*?)<\/div>/s)?.[1] ?? "";
const rowName = (frame) => rowMarkup(frame).match(/<b class="rm-name">([^<]+)<\/b>/)?.[1];
const dialogMarkup = (frame) => frame.slice(Math.max(0, frame.indexOf('<div class="rm-dialog ')));
const sourceText = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const storySource = () => sourceText("../src/features/landing/playback/story-controller.ts");

test("저장소 장면: 저장소를 고르는 단계 없이 「등록된 저장소」 행의 [분석 요청]에서 시작한다", () => {
  for (const [key, [requestScene, statusScene]] of Object.entries(repositoryScenes)) {
    assert.ok(requestScene && statusScene, `${key}: 저장소 장면이 없다`);
    // 기능 1은 결과 화면(요약)까지, 대표 시연은 저장소 장면 두 개를 본다.
    const markup = key === "records" ? demoMarkup("records") : requestScene + statusScene;
    assert.doesNotMatch(markup, /radio|repository-choice|selection-|aria-checked/, `${key}: 저장소를 고르는 그림이 남아 있다`);
    const text = plainText(markup);
    for (const gone of ["선택됨", "분석 대상 선택", "저장소 선택", "선택한 저장소", "선택만으로", "분석하기", "연결된 저장소"]) assert.ok(!text.includes(gone), `${key}: 「${gone}」이 남아 있다`);
    assert.match(requestScene, /<span class="rm-tab rm-tab-on">등록된 저장소<\/span>/);
    assert.match(rowMarkup(requestScene), /<span class="secondary16" data-target="request">분석 요청<\/span>/, `${key}: [분석 요청]이 행에 없다`);
    assert.equal(repositoryActions[key][0][0].target, "request", `${key}: 첫 클릭이 행의 [분석 요청]이 아니다`);
  }
});

test("저장소 장면: 동의는 [분석 요청]이 연 모달에서 하고, 분석 상태와 [캐치카드 보기]는 요청한 그 행에 보인다", () => {
  for (const [key, [requestScene, statusScene]] of Object.entries(repositoryScenes)) {
    const [[request, consent], statusActions] = repositoryActions[key];
    const dialog = dialogMarkup(requestScene);
    const opened = timeOf(dialog.match(/^<div class="rm-dialog rm-keep"[^>]*>/)?.[0] ?? "", "data-from");
    assert.ok(request.click < opened && opened <= request.end, `${key}: 모달은 [분석 요청]을 누른 뒤에 열린다`);
    assert.ok(!rowMarkup(requestScene).includes("consent-request"), `${key}: [동의하고 분석 요청]은 행이 아니라 모달에 있다`);
    const consentTag = openTag(dialog, "consent-request");
    assert.ok(consentTag.startsWith('<span class="action16"'), `${key}: 모달 안에 [동의하고 분석 요청]이 없다`);
    assert.equal(consent.target, "consent-request");
    assert.ok(opened <= consent.start && consent.click < timeOf(consentTag, "data-disable-after"), `${key}: 누를 때 모달이 열려 있고 단추를 누를 수 있다`);
    assert.match(plainText(dialog), /^분석 요청×.*분석 안내.*동의하고 분석 요청요청 중…분석 요청을 접수했습니다/s, `${key}: 모달의 차례`);

    assert.equal(statusScene.split('<div class="rm-row">').length - 1, 1, `${key}: 상태 장면의 행은 하나다`);
    assert.equal(rowName(statusScene), rowName(requestScene), `${key}: 상태는 요청한 행에 보인다`);
    const row = rowMarkup(statusScene);
    assert.match(row, /<span class="rm-badge"[^>]*>… 분석 중<\/span><span class="rm-badge rm-success"[^>]*>✓ 성공<\/span>/, `${key}: 행의 분석 상태`);
    const show = statusActions.at(-1);
    const showTag = openTag(row, "show-catches");
    assert.ok(showTag, `${key}: [캐치카드 보기]가 요청한 행에 없다`);
    const success = timeOf(row.match(/<span class="rm-badge rm-success"[^>]*>/)?.[0] ?? "", "data-from");
    assert.equal(timeOf(showTag, "data-from"), success, `${key}: [캐치카드 보기]는 성공 표시와 함께 나타난다`);
    assert.ok(success <= show.start, `${key}: 포인터가 가기 전에 [캐치카드 보기]가 보인다`);
  }
});

test("저장소 장면: 포인터가 범위의 단추를 그 순서로 누르고, 자막과 재생 단계 설명이 같은 순서를 말한다", () => {
  const targets = (actions) => actions.map((action) => `${action.kind}:${action.target}`);
  assert.deepEqual(repositoryActions.hero.map(targets), [["click:request", "click:consent-request"], ["click:show-catches"]]);
  assert.deepEqual(repositoryActions.records.map(targets), [["click:request", "click:consent-request"], ["click:refresh-status", "click:show-catches"]]);
  const label = { request: "분석 요청", "consent-request": "동의하고 분석 요청", "refresh-status": "상태 새로고침", "show-catches": "캐치카드 보기" };
  for (const [key, scenes] of Object.entries(repositoryScenes)) {
    scenes.forEach((frame, index) => {
      for (const { target } of repositoryActions[key][index]) {
        const tag = openTag(frame, target);
        assert.ok(tag, `${key}: ${target} 대상이 없다`);
        assert.ok(plainText(frame.slice(frame.indexOf(tag) + tag.length)).startsWith(label[target]), `${key}: ${target}의 글자`);
      }
    });
  }

  const inOrder = (text, words) => {
    let at = -1;
    for (const word of words) {
      const next = text.indexOf(word, at + 1);
      assert.ok(next > at, `「${text}」에서 「${word}」의 순서`);
      at = next;
    }
  };
  inOrder(demoConfig.hero.captions[1], ["등록된 저장소", "분석 요청", "분석 안내", "동의하고 분석 요청"]);
  inOrder(demoConfig.hero.captions[2], ["같은 행", "캐치카드 보기"]);
  inOrder(demoConfig.records.captions[0], ["등록된 저장소", "분석 요청", "분석 안내", "동의하고 분석 요청"]);
  inOrder(demoConfig.records.captions[1], ["분석 중", "상태 새로고침", "같은 행", "캐치카드 보기"]);
  const steps = [...storySource().matchAll(/^\s*\["records", "([^"]+)", \[.*\], "([^"]+)"\],$/gm)].map((match) => `${match[1]}: ${match[2]}`);
  assert.equal(steps.length, 4);
  inOrder(steps.join(" | "), ["등록된 저장소", "분석 요청", "동의 모달", "분석 안내", "동의하고 분석 요청", "같은 행", "상태 새로고침", "같은 행", "캐치카드 보기"]);
  for (const text of [...demoConfig.hero.captions.slice(1, 3), ...demoConfig.records.captions.slice(0, 2), ...steps]) assert.doesNotMatch(text, /선택|분석하기/, `옛 흐름: ${text}`);
});

test("저장소 장면을 바꿔도 대표 시연 7장면·3회와 기능 1~4의 13단계(4·3·2·4)·시각은 그대로다", () => {
  assert.deepEqual(demoConfig.hero.durations, [6000, 8000, 8500, 6000, 7000, 9600, 6500]);
  assert.equal(HERO_REPEATS, 3);
  assert.deepEqual(demoConfig.records.durations, [17500, 9500, 5000]);
  const source = storySource();
  const keys = [...source.matchAll(/^\s*\["(records|evidence|verification|publication)", "/gm)].map((match) => match[1]);
  assert.deepEqual(["records", "evidence", "verification", "publication"].map((key) => keys.filter((value) => value === key).length), [4, 3, 2, 4]);
  const segments = [...source.matchAll(/^\s*\["records", "[^"]+", (\[.*\]), "[^"]+"\],$/gm)].map((match) => JSON.parse(match[1]));
  assert.deepEqual(segments, [[[0, 0, 2600, 2600], [0, 5000, 5000, 200]], [[0, 10500, 14000, 3000]], [[1, 1500, 5000, 3500]], [[1, 7200, 9300, 2100], [2, 0, 0, 250]]]);
  const times = (actions) => actions.map(({ start, arrive, click, end }) => [start, arrive, click, end]);
  assert.deepEqual(repositoryActions.hero.map(times), [[[1200, 1900, 2400, 2850], [5000, 5700, 6400, 6850]], [[5700, 6400, 7100, 7550]]]);
  assert.deepEqual(repositoryActions.records.map(times), [[[900, 1550, 2000, 2450], [11000, 11650, 12200, 12650]], [[2800, 3450, 3900, 4350], [7500, 8150, 8600, 9050]]]);
});

test("저장소 장면의 글자는 앱(저장소 관리·분석 요청)의 글자와 같다", () => {
  const management = sourceText("../src/features/repository-management/repository-management.tsx");
  const panels = sourceText("../src/features/repository-management/repository-panels.tsx");
  const section = sourceText("../src/features/analysis-request/analysis-request-section.tsx");
  const notice = sourceText("../../api/src/analysis-intake/analysis-notice.ts");
  const glyph = (icon) => panels.match(new RegExp(`\\b${icon}: "([^"]+)"`))?.[1];
  const consentSentence = "[동의하고 분석 요청]을 누르면 위 안내에 동의하고 이 저장소의 분석을 요청합니다. 이 동의는 이번 요청에만 쓰입니다.";
  // [그린 글자, 앱이 그 글자를 그리는 근거]
  const pairs = [
    ["저장소 관리", management.includes(">저장소 관리</h2>")],
    ["✓ GitHub 연결됨", management.includes('<span aria-hidden="true">✓</span> GitHub 연결됨</span>')],
    ["등록된 저장소", management.includes('{ id: "registered", label: "등록된 저장소" }')],
    ["URL로 추가", management.includes('{ id: "add", label: "URL로 추가" }')],
    ["등록된 저장소 1개", panels.includes("`등록된 저장소 ${total}개`")],
    ["상태 새로고침", panels.includes(">상태 새로고침</button>")],
    ["저장소 상태를 다시 불러오고 있습니다.", panels.includes(">저장소 상태를 다시 불러오고 있습니다.</p>")],
    ["○ 분석 전", panels.includes('<span aria-hidden="true">○</span> {NOT_ANALYZED_LABEL}') && NOT_ANALYZED_LABEL === "분석 전"],
    ["… 분석 중", panels.includes("{GLYPH[icon]}</span> {STATUS_LABEL[icon]}") && glyph("analyzing") === "…" && STATUS_LABEL.analyzing === "분석 중"],
    ["✓ 성공", glyph("success") === "✓" && STATUS_LABEL.success === "성공"],
    ["분석 요청", panels.includes("{who}분석 요청</button>") && management.includes('request: "분석 요청"')],
    ["캐치카드 보기", panels.includes("{who}캐치카드 보기</button>")],
    ["×", management.includes('aria-label="닫기" onClick={closeDialog}>×</button>')],
    ["닫기", management.includes("onClick={closeDialog}>닫기</button>")],
    ["분석 안내", section.includes(': "분석 안내"}</h3>')],
    ["분석할 저장소:", section.includes('"분석할 저장소: "')],
    ["요청 중인 저장소:", section.includes('"요청 중인 저장소: "')],
    ["저장소:", section.includes(': "저장소: "}')],
    [consentSentence, section.includes(`"${consentSentence}"`)],
    ["동의하고 분석 요청", /\n\s+동의하고 분석 요청\n/.test(section)],
    ["요청 중…", section.includes(">요청 중…</button>")],
    ["분석 요청을 접수했습니다. 분석이 끝난 것은 아닙니다.", requestText.accepted === "분석 요청을 접수했습니다. 분석이 끝난 것은 아닙니다."],
  ];
  const drawn = new Set();
  for (const frame of [...repositoryScenes.hero, ...repositoryScenes.records]) {
    // 창 머리줄(브라우저 자리)은 앱 글자가 아니다. 그 아래 화면만 본다.
    const content = frame.slice(frame.indexOf('class="app-content'));
    for (const [, text] of content.matchAll(/>([^<>]+)</g)) if (text.trim()) drawn.add(text.trim());
  }
  const allowed = new Map(pairs);
  for (const text of drawn) {
    if (text === "sample-project") continue; // 가상 예시 저장소 이름
    if (text.endsWith("\u00a0⋯")) {
      // 분석 안내는 고지 원문(api의 REAL_NOTICE) 한 줄의 첫 문장만 옮기고 「⋯」로 줄인다.
      assert.ok(notice.includes(`'${text.slice(0, -2)} `), `고지 원문에 없는 문장: ${text}`);
      continue;
    }
    assert.ok(allowed.has(text), `앱에 없는 글자를 그렸다: ${text}`);
  }
  for (const [text, inApp] of pairs) {
    assert.ok(inApp, `앱 글자가 바뀌었다(시연도 함께 고친다): ${text}`);
    assert.ok(drawn.has(text), `시연에 없다: ${text}`);
  }
});

test("저장소 장면도 그림이다: 시연 코드는 요청·이동·저장을 하지 않는다", () => {
  for (const file of ["demos/demo-parts.tsx", "demos/hero-demo.tsx", "demos/records-demo.tsx"]) {
    const code = sourceText(`../src/features/landing/${file}`);
    assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|sendBeacon|useRouter|router\.|location\.|href=|onClick|onSubmit|<form|<button|<a\s|localStorage|sessionStorage/, `${file}: 시연이 실제 동작에 연결됐다`);
    for (const [, from] of code.matchAll(/^import .* from "([^"]+)";$/gm)) assert.ok(from === "react" || from === "./demo-parts", `${file}: 시연 그림이 ${from}을 부른다`);
  }
  for (const frame of [...repositoryScenes.hero, ...repositoryScenes.records]) {
    assert.doesNotMatch(frame, /<(a|button|input|textarea|select|form|dialog)[\s>]|\son[a-z]+=|tabindex|role="(button|dialog|tab)"/, "저장소 장면에 누를 수 있는 요소가 있다");
  }
});

test("스크롤 단계: 흐른 시간은 원래 시간표의 정해진 구간으로 옮겨진다", () => {
  const start = (scene) => scene * 100000;
  const step = { duration: 2800, segments: [[0, 0, 2600, 2600], [0, 5000, 5000, 200]], elapsed: 0 };
  assert.deepEqual(mapStep(step, start), { scene: 0, local: 0, elapsed: 0 });
  assert.deepEqual(mapStep({ ...step, elapsed: 1300 }, start), { scene: 0, local: 1300, elapsed: 1300 });
  assert.deepEqual(mapStep({ ...step, elapsed: 2700 }, start), { scene: 0, local: 5000, elapsed: 5000 }, "둘째 구간은 한 시각에 머문다");
  assert.deepEqual(mapStep({ ...step, elapsed: 99999 }, start), { scene: 0, local: 5000, elapsed: 5000 }, "끝난 단계는 마지막 화면을 유지한다");
  const compressed = { duration: 3000, segments: [[0, 10500, 14000, 3000]], elapsed: 1500 };
  assert.equal(mapStep(compressed, start).local, 12250, "길이를 줄인 구간은 비율로 옮긴다");
  assert.deepEqual(mapStep({ duration: 250, segments: [[3, 0, 0, 250]], elapsed: 100 }, start), { scene: 3, local: 0, elapsed: 300000 });
});

test("스크롤 길이: 단계별 시작 위치가 늘어나는 순서이고 화면 높이에 따라 정해진다", () => {
  for (const height of [500, 700, 800]) {
    const story = mobileBands(height);
    assert.equal(story.offsets.length, 13);
    assert.deepEqual(story.offsets, [...story.offsets].sort((a, b) => a - b));
    assert.ok(story.unit >= 400 && story.unit <= 520);
    assert.ok(story.travel > story.offsets[12]);
    for (const width of [390, 1366]) {
      const recipient = recipientBands(width, height);
      assert.equal(recipient.offsets.length, 6);
      assert.ok(recipient.total > recipient.offsets[5]);
    }
  }
  assert.equal(mobileBands(700).unit, 455);
  assert.equal(recipientBands(1366, 650).unit, 260);
  assert.equal(recipientBands(390, 700).unit, 455);
});

test("화면 맞춤: 들어가면 가운데, 안 들어가면 여백 아래에서 시작하고 넘친 만큼을 알린다", () => {
  assert.equal(viewportGutter(1366, 650), 8);
  assert.equal(viewportGutter(1440, 790), 16);
  assert.equal(viewportGutter(390, 800), 8);
  assert.deepEqual(planFit(790, 0, 600, 16), { top: 95, available: 758, deficit: 0, fit: true });
  assert.deepEqual(planFit(500, 0, 620, 8), { top: 8, available: 484, deficit: 136, fit: false });
  assert.equal(endingHolds(600, 650, 0), true);
  assert.equal(endingHolds(652, 650, 0), false, "버튼이 화면 아래로 밀리는 높이에서는 고정하지 않는다");
  assert.equal(endingHolds(0, 650, 0), false);
});

test("가림 대기: 대상이 보이는 범위 안에 있어야 읽힌 것으로 본다", () => {
  const clip = { top: 100, bottom: 500, left: 0, right: 390 };
  const rect = (top, bottom) => ({ top, bottom, left: 20, right: 370, width: 350, height: bottom - top });
  assert.equal(readableRect(rect(120, 160), clip), true);
  assert.equal(readableRect(rect(480, 520), clip), false, "아래로 잘린 대상");
  assert.equal(readableRect(rect(80, 120), clip), false, "위로 잘린 대상");
  assert.equal(readableRect(rect(60, 560), clip), true, "범위보다 큰 대상은 범위의 60% 이상을 채우면 된다");
  assert.equal(readableRect(rect(380, 900), clip), false);
  assert.equal(readableRect({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }, clip), false, "그려지지 않은 대상");
});

test("동작 줄이기: 구간 위로 올라가면 첫 단계로 되돌리고, 처음 들어올 때는 고정 지점에서 고른다 (#680)", () => {
  const start = 2000;
  // 처음: 고정 지점에 닿기 전에는 고르지 않고, 닿으면 그 위치의 단계를 고른다.
  assert.equal(reducedPick(1500, start, -1, 0), null);
  assert.equal(reducedPick(2000, start, -1, 0), 0);
  assert.equal(reducedPick(5200, start, -1, 4), 4);
  // 구간 안: 단계가 같으면 그대로, 다르면 바꾼다.
  assert.equal(reducedPick(5200, start, 4, 4), null);
  assert.equal(reducedPick(5200, start, 12, 4), 4);
  // 끝까지 본 뒤 구간 위로 올라가면 첫 단계로 되돌린다(되돌리지 않으면 다시 내려올 때 마지막 단계가 먼저 보인다).
  assert.equal(reducedPick(0, start, 12, 0), 0);
  assert.equal(reducedPick(1999, start, 5, 0), 0);
  assert.equal(reducedPick(0, start, 0, 0), null);
  // 두 구간이 같은 판정을 쓴다.
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  for (const path of ["../src/features/landing/playback/story-controller.ts", "../src/features/landing/playback/recipient-controller.ts"]) {
    assert.match(read(path), /const next = reducedPick\(window\.scrollY, bounds\[0\], active, index\);/, path);
    assert.doesNotMatch(read(path), /window\.scrollY >= bounds\[0\] && index !== active/, path);
  }
});
