import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { previewCatches, previewRepositories } from "../src/features/assets/fixtures.ts";

const viewUrl = new URL("../src/features/assets/assets-view.tsx", import.meta.url);
const revisitUrl = new URL("../src/features/assets/revisit-facts.tsx", import.meta.url);
const cssUrl = new URL("../src/features/assets/assets.module.css", import.meta.url);
// 기존 TypeScript로 화면을 렌더링한다. 이 검사는 문구를 보며 CSS 배치는 브라우저에서 확인한다.
// 목록 카드 제목의 2줄 말줄임 클래스(CR1 BR6.1)만 이름을 돌려줘 붙었는지 본다. 다른 클래스는 비워 둔다.
// 상세가 부르는 「다시 볼 곳」 칸(NC3 revisit-facts.tsx)도 같은 방식으로 변환한다.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./revisit-facts" && context.parentURL === viewUrl.href) return { url: revisitUrl.href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === cssUrl.href) return { format: "module", shortCircuit: true, source: 'export default { titleClamp: "titleClamp" };' };
    if (url !== viewUrl.href && url !== revisitUrl.href) return nextLoad(url, context);
    return {
      format: "module", shortCircuit: true,
      source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
      }).outputText,
    };
  },
});
const { AssetsView } = await import(viewUrl.href);
hooks.deregister();

function detailMarkup(item) {
  const html = renderToStaticMarkup(createElement(AssetsView, {
    dataMode: "api", items: [item], detailItem: item, selectedId: item.catchId,
    repositories: [], repositoryId: "", listState: "ready", detailState: "ready",
    repositoryManagement: null,
  }));
  return html.match(/<dialog\b[\s\S]*?<\/dialog>/)?.[0] ?? assert.fail("Catch 상세가 렌더링되어야 한다");
}

for (const [status, content, draftText] of [
  ["GENERATED", "[합성] 생성된 설명", "[합성] 생성된 설명"],
  ["FAILED", null, "설명 초안을 생성하지 못했습니다."],
  // CR3 BR7.1(S10): NOT_GENERATED면 설명 칸을 그리지 않는다(아래 S10 시험).
  ["NOT_GENERATED", null, null],
]) {
  for (const title of ["[합성] 제목", null]) {
    test(`${status} · 제목 ${title === null ? "없음" : "있음"}: 존재하는 생성물만 완료로 안내한다`, () => {
      const html = detailMarkup({ ...previewCatches[0], title, draft: { status, content } });
      // CR1 BR6.3(S15): 상세 안내의 「설명」은 「설명 초안」이다. 「제목」만인 경우와 나머지 글은 그대로다.
      const expected = status === "GENERATED" ? (title === null ? "설명 초안" : "제목과 설명 초안") : title === null ? null : "제목";
      if (expected) assert.ok(html.includes(`<p>${expected}은 CatchU가 GitHub 기록에서 자동으로 만들었습니다`));
      else assert.doesNotMatch(html, /자동으로 만들었습니다/);
      if (status !== "GENERATED") assert.doesNotMatch(html, /설명 초안은 CatchU가|설명은 CatchU가/);
      if (draftText === null) assert.doesNotMatch(html, /캐치카드 설명 초안/);
      else assert.ok(html.includes(draftText));
      assert.ok(html.includes("사실과 다르면 불일치를 표시하거나 공개하지 마세요."));
    });
  }
}

test("S10: 설명 초안이 NOT_GENERATED면 상세에 「Catch 설명 초안」 칸(제목·안내 글)이 없어 화면 낭독기에도 읽히지 않는다", () => {
  const html = detailMarkup({ ...previewCatches[0], draft: { status: "NOT_GENERATED", content: null } });
  assert.doesNotMatch(html, /캐치카드 설명 초안/);
  assert.doesNotMatch(html, /생성된 설명 초안이 없습니다/);
  // 칸만 빠지고 다른 상세 칸(질문 등)은 그대로다.
  assert.ok(html.includes("생각해 볼 질문"));
});

test("S11: 설명 초안이 FAILED면 칸과 지금 안내를 그대로 보인다", () => {
  const html = detailMarkup({ ...previewCatches[0], draft: { status: "FAILED", content: null } });
  // #713: 초안 칸이 사실·근거 위로 올라가 「아래의」다.
  assert.ok(html.includes("<h3>캐치카드 설명 초안</h3><p>설명 초안을 생성하지 못했습니다. 아래의 사실과 근거는 확인할 수 있습니다.</p>"));
});

for (const [name, content] of [["null", null], ["빈 문자열", ""], ["공백", " \n\t "]]) {
  for (const title of ["[합성] 제목", null]) {
    test(`설명 본문 ${name} · 제목 ${title === null ? "없음" : "있음"}: GENERATED여도 설명 완료·빈 본문으로 표시하지 않는다`, () => {
      const html = detailMarkup({ ...previewCatches[0], title, draft: { status: "GENERATED", content } });
      if (title === null) assert.doesNotMatch(html, /자동으로 만들었습니다/);
      else assert.ok(html.includes("<p>제목은 CatchU가 GitHub 기록에서 자동으로 만들었습니다"));
      assert.doesNotMatch(html, /설명 초안은 CatchU가|설명은 CatchU가/);
      assert.ok(html.includes("<h3>캐치카드 설명 초안</h3><p>생성된 설명 초안이 없습니다.</p>"));
      assert.ok(html.includes("사실과 다르면 불일치를 표시하거나 공개하지 마세요."));
    });
  }
}

// #454 완료 기준: 공개 상태 걸러 보기, 저장소와 함께 쓰기, 맞는 Catch가 없을 때 안내.
function listMarkup({ repositoryId = "", visibility = "", items = previewCatches, hasMore = false, authorDescription, dataMode } = {}) {
  return renderToStaticMarkup(createElement(AssetsView, {
    items, repositories: previewRepositories, repositoryId, visibility, hasMore, authorDescription, dataMode,
    listState: "ready", detailState: "ready", selectedId: null, repositoryManagement: null,
  }));
}
const shownCatchIds = (html) => previewCatches.filter((item) => item.title
  ? html.includes(`>${item.title}</span></button>`) : html.includes("상세 보기 ↗</button>")).map((item) => item.catchId);

for (const [visibility, repositoryId] of [["", ""], ["PUBLIC", ""], ["PRIVATE", ""], ["PUBLIC", "demo-web"], ["PRIVATE", "demo-api"]]) {
  test(`공개 상태 ${visibility || "전체"} · 저장소 ${repositoryId || "전체"}: 두 조건에 맞는 Catch만 보인다`, () => {
    const html = listMarkup({ visibility, repositoryId });
    const expected = previewCatches.filter((item) => (!visibility || item.visibility === visibility)
      && (!repositoryId || item.repositoryId === repositoryId)).map((item) => item.catchId);
    assert.ok(expected.length > 0);
    assert.deepEqual(shownCatchIds(html), expected);
    assert.ok(html.includes(`${expected.length}개의 캐치카드`));
  });
}

test("공개 상태 선택지는 전체·공개 설정·미공개 세 가지다", () => {
  const select = listMarkup({ visibility: "PRIVATE" }).match(/공개 상태<select[\s\S]*?<\/select>/)?.[0] ?? assert.fail("공개 상태 선택이 있어야 한다");
  assert.deepEqual([...select.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map((match) => [match[1], match[2]]),
    [["", "전체"], ["PUBLIC", "공개 설정"], ["PRIVATE", "미공개"]]);
  assert.match(select, /<option value="PRIVATE" selected="">/);
});

test("고른 공개 상태에 맞는 Catch가 없으면 조건 안내를 보이고 저장소 없음 안내와 구분한다", () => {
  const privateOnly = previewCatches.filter((item) => item.visibility === "PRIVATE");
  const html = listMarkup({ visibility: "PUBLIC", items: privateOnly });
  assert.ok(html.includes("<h3>공개 설정한 캐치카드가 없습니다</h3>"));
  assert.ok(html.includes("공개 상태를 전체로 바꾸면 다른 캐치카드를 볼 수 있습니다."));
  assert.doesNotMatch(html, /개의 캐치카드</);

  const inRepository = listMarkup({ visibility: "PUBLIC", repositoryId: "demo-api", items: privateOnly });
  assert.ok(inRepository.includes("<h3>이 저장소에 공개 설정한 캐치카드가 없습니다</h3>"));

  const more = listMarkup({ visibility: "PUBLIC", items: privateOnly, hasMore: true });
  assert.ok(more.includes("불러온 캐치카드 중에는 없습니다. 더 보기로 이어서 불러오거나 공개 상태를 전체로 바꿔 보세요."));
  assert.ok(more.includes(">더 보기</button>"));

  const emptyRepository = listMarkup({ visibility: "PRIVATE", repositoryId: "empty-repo" });
  assert.ok(emptyRepository.includes("<h3>이 저장소에서 표시할 캐치카드가 없습니다</h3>"));
  assert.doesNotMatch(emptyRepository, /미공개 캐치카드가 없습니다/);
});

// CR1 화면(BR6.1·BR6.3, S13·S15). 2줄 말줄임 모양 자체는 브라우저에서 확인한다.
const longTitle = "로그인 오류 메시지를 사용자에게 보여 주는 방식과 재시도 안내를 정리하고 실패한 요청을 다시 보내는 흐름을 바꿨다 ".repeat(2).trim();

test("S13: 목록 카드 제목에 2줄 말줄임 클래스가 붙고 버튼 글은 전체 제목이다. 상세 제목은 줄이지 않는다", () => {
  assert.ok(longTitle.length >= 100);
  const item = { ...previewCatches[0], title: longTitle };
  const html = listMarkup({ items: [item] });
  assert.ok(html.includes(`<span class="titleClamp">${longTitle}</span></button>`));
  const detail = detailMarkup(item);
  assert.ok(detail.includes(`>${longTitle}</h3>`));
  assert.doesNotMatch(detail, /titleClamp/);
  const css = readFileSync(cssUrl, "utf8");
  assert.match(css, /\.titleClamp\s*\{[^}]*-webkit-line-clamp:\s*2/);
});

test("S15: 구직자 목록 안내도 상세와 같이 「제목과 설명 초안」이고 나머지 글은 그대로다", () => {
  const html = listMarkup();
  assert.ok(html.includes("<p>제목과 설명 초안은 CatchU가 GitHub 기록에서 자동으로 만들었습니다<br/>사실과 다르면 불일치를 표시하거나 공개하지 마세요.</p>"));
  assert.doesNotMatch(html, /제목과 설명은/);
});

test("옛 꼴 작업 사실(SHA가 든 첫 줄, 다른 계정 문장)을 가진 Catch도 목록·상세에 그대로 그린다", () => {
  const oldFacts = [
    "PR 없이 병합한 병합 커밋 0123456789ab",
    "이 병합이 들인 커밋에 연동 계정이 작성자로 기록되지 않은 커밋이 없다",
  ];
  const item = { ...previewCatches[0], workFacts: oldFacts };
  assert.ok(listMarkup({ items: [item] }).includes(`>${oldFacts[0]}</p>`));
  const detail = detailMarkup(item);
  for (const fact of oldFacts) assert.ok(detail.includes(fact), fact);
});

test("태그 꼴 제목·작업 사실 둘째 줄은 HTML로 해석하지 않고 글자로 그린다", () => {
  const tag = "<script>alert(1)</script><b>굵게</b>";
  const item = { ...previewCatches[0], title: tag, workFacts: ["PR #3, 상태 병합됨", `PR 제목: "${tag}"`] };
  for (const html of [listMarkup({ items: [item] }), detailMarkup(item)]) {
    assert.doesNotMatch(html, /<script>|<b>굵게/);
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;&lt;b&gt;굵게&lt;/b&gt;"));
  }
});

// 새 Catch NC1 — 내 Catch 목록 「작성자 설명」 선택 칸과 빈 결과(US4.1·US4.2, BR5.4~BR5.6), 상세 순서와 질문 아래 문구(US3.1, BR4.1·BR4.2).
// 먼저 정한 실패 조건: 선택 칸에 보이는 label이 없음, 「씀」 빈 결과가 「아직 표시할 캐치카드가 없습니다」로 보임, 카드에 설명 여부가 보임,
// API 방식에서 저장 뒤 바뀐 항목을 화면이 다시 걸러 지금 쪽이 바뀜, 설명 초안·질문이 작성자 설명 편집보다 아래에 있음.
const writtenIds = previewCatches.filter((item) => item.hasAuthorDescription).map((item) => item.catchId);

test("AC4.1.4 선택 칸은 저장소·공개 상태 다음에 보이는 label 「작성자 설명」과 전체·씀·안 씀이고, 걸러 본 개수는 aria-live=polite다", () => {
  assert.ok(writtenIds.length > 0 && writtenIds.length < previewCatches.length, "고정 자료에 쓴 것과 안 쓴 것이 섞여 있다");
  const html = listMarkup({ authorDescription: "written" });
  const labels = [...html.matchAll(/<label[^>]*>([^<]+)<select/g)].map((match) => match[1]);
  assert.deepEqual(labels, ["저장소", "공개 상태", "작성자 설명"]);
  const select = html.match(/작성자 설명<select[\s\S]*?<\/select>/)?.[0] ?? assert.fail("작성자 설명 선택이 있어야 한다");
  assert.deepEqual([...select.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map((match) => [match[1], match[2]]),
    [["all", "전체"], ["written", "씀"], ["unwritten", "안 씀"]]);
  assert.match(select, /<option value="written" selected="">/);
  assert.match(html, new RegExp(`<p[^>]*aria-live="polite"[^>]*>${writtenIds.length}개의 캐치카드</p>`));
});

test("미리보기 방식은 hasAuthorDescription으로 화면 안에서 거르고, 주소 매개변수의 모르는 값은 전체다", async () => {
  assert.deepEqual(shownCatchIds(listMarkup({ authorDescription: "written" })), writtenIds);
  assert.deepEqual(shownCatchIds(listMarkup({ authorDescription: "unwritten" })), previewCatches.filter((item) => !item.hasAuthorDescription).map((item) => item.catchId));
  assert.equal(shownCatchIds(listMarkup({})).length, previewCatches.length);
  const { parseAuthorDescriptionFilter } = await import(viewUrl.href);
  assert.deepEqual(["written", "unwritten", "all", "WRITTEN", "", null].map(parseAuthorDescriptionFilter),
    ["written", "unwritten", "all", "all", "all", "all"]);
});

test("AC4.1.3 「씀」인데 서버가 빈 목록을 주면 그 조건의 안내가 먼저 보이고 저장소를 골랐으면 「이 저장소에 」가 붙으며 저장소 등록 문구는 없다", () => {
  const empty = listMarkup({ dataMode: "api", items: [], authorDescription: "written" });
  assert.ok(empty.includes("<h3>작성자 설명을 쓴 캐치카드가 없습니다</h3>"));
  assert.ok(empty.includes("작성자 설명을 전체로 바꾸면 다른 캐치카드를 볼 수 있습니다."));
  assert.doesNotMatch(empty, /아직 표시할 캐치카드가 없습니다|저장소 등록과 분석 상태|개의 캐치카드</);
  const inRepository = listMarkup({ dataMode: "api", items: [], authorDescription: "written", repositoryId: "demo-api" });
  assert.ok(inRepository.includes("<h3>이 저장소에 작성자 설명을 쓴 캐치카드가 없습니다</h3>"));
  // 공개 상태 칸이 함께 켜져 있어도 서버 빈 목록이면 작성자 설명 안내가 먼저다.
  assert.ok(listMarkup({ dataMode: "api", items: [], authorDescription: "written", visibility: "PUBLIC" }).includes("<h3>작성자 설명을 쓴 캐치카드가 없습니다</h3>"));
});

test("「안 씀」 빈 결과는 같은 꼴의 안내이고, 걸러 보기가 모두 전체인 빈 목록과 공개 상태 빈 결과는 지금 분기 그대로다", () => {
  const unwritten = listMarkup({ dataMode: "api", items: [], authorDescription: "unwritten" });
  assert.ok(unwritten.includes("<h3>작성자 설명을 쓰지 않은 캐치카드가 없습니다</h3>"));
  assert.ok(unwritten.includes("작성자 설명을 전체로 바꾸면 다른 캐치카드를 볼 수 있습니다."));
  const allEmpty = listMarkup({ dataMode: "api", items: [], authorDescription: "all" });
  assert.ok(allEmpty.includes("<h3>아직 표시할 캐치카드가 없습니다</h3>"));
  // #665: 위쪽 영역 이름이 「저장소 관리」로 바뀌어 빈 목록 안내도 그 이름을 가리킨다.
  assert.ok(allEmpty.includes("저장소 등록과 분석 상태는 위쪽 저장소 관리에서 확인할 수 있습니다."));
  const privateOnly = previewCatches.filter((item) => item.visibility === "PRIVATE");
  assert.ok(listMarkup({ dataMode: "api", items: privateOnly, authorDescription: "unwritten", visibility: "PUBLIC" }).includes("<h3>공개 설정한 캐치카드가 없습니다</h3>"));
});

// #665: 저장소 관리의 [캐치카드 보기]는 저장소 필터를 건 뒤 이 id(repository-management.tsx의 CATCH_LIST_TITLE_ID)로 초점을 옮긴다.
// id가 바뀌면 화면은 그대로이고 초점만 목록으로 가지 않으므로, 목록을 다시 읽는 중·실패·빈 목록에서도 이 id의 제목이 하나인지 본다.
// id를 바꿀 때는 저장소 관리 쪽 상수와 repository-management-tabs.test.mjs도 함께 고친다.
test("#665 내 Catch 목록 제목은 목록 상태와 관계없이 id catch-list-title인 h2 하나다(저장소 관리 [Catch 보기]가 이 id로 초점을 옮긴다)", () => {
  for (const [name, props] of [
    ["불러오는 중", { listState: "loading", items: [] }],
    ["불러오기 실패", { listState: "error", items: [] }],
    ["전체 목록", {}],
    ["저장소를 고른 목록", { repositoryId: "demo-api" }],
    ["저장소를 고른 빈 목록", { repositoryId: "demo-api", items: [] }],
  ]) {
    const html = renderToStaticMarkup(createElement(AssetsView, {
      dataMode: "api", items: previewCatches, repositories: previewRepositories, repositoryId: "", visibility: "",
      listState: "ready", detailState: "ready", selectedId: null, repositoryManagement: null, ...props,
    }));
    const titles = [...html.matchAll(/<(\w+)[^>]*\sid="catch-list-title"[^>]*>([^<]*)</g)].map((match) => [match[1], match[2]]);
    assert.deepEqual(titles, [["h2", "내 캐치카드"]], name);
  }
});

test("AC4.1.5 걸러 본 목록의 카드에는 설명 여부 표시·추천·순위가 없다", () => {
  for (const authorDescription of ["all", "written", "unwritten"]) {
    const html = listMarkup({ authorDescription });
    const cards = html.slice(html.indexOf("<ul"), html.lastIndexOf("</ul>"));
    assert.ok(cards.length > 0, authorDescription);
    assert.doesNotMatch(cards, /작성자 설명|설명 안 씀|씀|추천|순위/, authorDescription);
  }
});

test("AC4.2.1 API 방식에서 저장 뒤 설명이 생긴 항목도 지금 쪽에서 빠지지 않는다(화면이 다시 거르지 않음)", () => {
  const [a, b] = previewCatches.filter((item) => !item.hasAuthorDescription);
  const html = listMarkup({ dataMode: "api", items: [{ ...a, hasAuthorDescription: true }, b], authorDescription: "unwritten" });
  assert.ok(html.includes(">불러온 2개의 캐치카드</p>"));
});

test("AC3.1.1·AC3.1.2 NC3 S3 상세 순서는 제목·자동 생성 안내 → 캐치카드 설명 초안(#713) → 작업 사실·나의 기여 → 근거 → 생각해 볼 질문 → 작성자 설명 → 결정 줄이고 「현재 확인 상태」 칸은 없으며(#635) 사실이 없으면 다시 볼 곳 제목·칸이 없다", () => {
  const item = previewCatches[0];
  assert.deepEqual(item.revisitFacts, []);
  const html = renderToStaticMarkup(createElement(AssetsView, {
    dataMode: "api", items: [item], detailItem: item, selectedId: item.catchId, repositories: [], repositoryId: "",
    listState: "ready", detailState: "ready", repositoryManagement: null,
    descriptionEditor: createElement("section", { "data-testid": "catch-author-description" }, "편집 자리"),
    detailActions: createElement("section", { "data-testid": "catch-actions" }, "결정 자리"),
  }));
  const dialog = html.match(/<dialog\b[\s\S]*?<\/dialog>/)[0];
  assert.notEqual(item.title, null);
  const order = [`>${item.title}</h3>`, "자동으로 만들었습니다", "<h3>캐치카드 설명 초안</h3>", "<h3>작업에서 확인된 사실</h3>", "<h3>나의 기여</h3>", "<h3>근거</h3>", "<h3>생각해 볼 질문",
    'data-testid="catch-author-description"', 'data-testid="catch-actions"', ">목록으로 돌아가기</button>"].map((needle) => dialog.indexOf(needle));
  assert.ok(order.every((position) => position >= 0), String(order));
  assert.deepEqual([...order].sort((x, y) => x - y), order);
  assert.doesNotMatch(dialog, /현재 확인 상태|작업 사실<\/dt>|팝업을 열어도/);
  assert.doesNotMatch(dialog, /다시 볼 곳|revisit-facts/);
});

// 새 Catch NC3 BR9.1(S3): 「다시 볼 곳」은 근거 바로 아래, 기록 칸 맨 끝이다(설명 초안은 #713에서 제목 아래로 옮겼다). 사실이 없으면 그리지 않는다.
const sha40 = (letter) => letter.repeat(40);
const withFacts = { ...previewCatches[0], sourceMode: "LIVE",
  revisitFacts: [{ kind: "REWORKED_LINES", paths: ["src/a.ts"], commits: [sha40("a"), sha40("b")] }] };

test("NC3 BR9.1 다시 볼 곳 칸은 근거 아래·기록 칸 끝(쓰기 칸 앞)에 h3와 「본인만 확인」으로 있고 목록 카드에는 없다", () => {
  const dialog = detailMarkup(withFacts);
  const order = ["<h3>캐치카드 설명 초안</h3>", "<h3>근거</h3>", 'data-testid="revisit-facts"', "<h3>다시 볼 곳 <span", 'aria-label="질문과 작성자 설명"']
    .map((needle) => dialog.indexOf(needle));
  assert.ok(order.every((position) => position >= 0), String(order));
  assert.deepEqual([...order].sort((x, y) => x - y), order);
  assert.ok(dialog.includes("<h3>다시 볼 곳 <span>본인만 확인</span></h3>"));
  assert.equal((dialog.match(/data-testid="revisit-facts-item"/g) ?? []).length, 1);
  const html = renderToStaticMarkup(createElement(AssetsView, {
    dataMode: "api", items: [withFacts], selectedId: null, repositories: [], repositoryId: "",
    listState: "ready", detailState: "ready", repositoryManagement: null,
  }));
  assert.doesNotMatch(html, /다시 볼 곳|src\/a\.ts|aaaaaaa/, "목록 카드에는 사실이 보이지 않는다");
});

test("NC3 BR9.3 상세의 저장소 이름이 불러와졌을 때만 커밋 링크이고, 예시 자료(preview)는 글자다", () => {
  const props = (dataMode, repositories) => ({
    dataMode, items: [withFacts], detailItem: withFacts, selectedId: withFacts.catchId, repositoryId: "",
    repositories, listState: "ready", detailState: "ready", repositoryManagement: null,
  });
  const repository = [{ repositoryId: withFacts.repositoryId, name: "synthetic-owner/synthetic-repo" }];
  const linked = renderToStaticMarkup(createElement(AssetsView, props("api", repository)));
  assert.ok(linked.includes(`href="https://github.com/synthetic-owner/synthetic-repo/commit/${sha40("a")}"`));
  for (const html of [renderToStaticMarkup(createElement(AssetsView, props("api", []))),
    renderToStaticMarkup(createElement(AssetsView, props("preview", repository)))]) {
    assert.doesNotMatch(html, /revisit-facts-commit-link|synthetic-repo\/commit\//);
    assert.ok(html.includes("커밋 aaaaaaa에서 넣은 줄을 커밋 bbbbbbb에서 다시 고침: src/a.ts"));
  }
});

test("AC3.1.3 질문 아래 문구는 「질문을 보고 아래 칸에 자기 말로 적어 보세요.」이고 답 저장 안내와 질문별 답 칸은 없다", () => {
  const html = detailMarkup(previewCatches[0]);
  const questions = html.slice(html.indexOf("<h3>생각해 볼 질문"), html.indexOf(">목록으로 돌아가기</button>"));
  assert.ok(questions.length > 0);
  assert.ok(questions.includes("질문을 보고 아래 칸에 자기 말로 적어 보세요."));
  assert.doesNotMatch(html, /질문에 대한 답변을 저장하는 기능은 제공하지 않습니다/);
  assert.doesNotMatch(questions, /<textarea|<input/);
});

test("Catch 상세 머리말 안에 detailNotice(모달 안 재인증 안내 자리)를 닫기 다음 줄로 그리고, 없으면 자리도 만들지 않는다 (#467)", () => {
  const item = previewCatches[0];
  const render = (detailNotice) => renderToStaticMarkup(createElement(AssetsView, {
    dataMode: "api", items: [item], detailItem: item, selectedId: item.catchId,
    repositories: [], repositoryId: "", listState: "ready", detailState: "ready",
    repositoryManagement: null, detailNotice,
  })).match(/<dialog\b[\s\S]*?<\/dialog>/)?.[0] ?? assert.fail("Catch 상세가 렌더링되어야 한다");
  const heading = (html) => html.match(/<div[^>]*data-reauth-sticky-container=""[^>]*>[\s\S]*?<h2 id="catch-detail-title">/)?.[0] ?? assert.fail("머리말에 표시가 있어야 한다");

  const withNotice = render(createElement("aside", { "data-test": "modal-reauth" }, "다시 로그인해 주세요."));
  heading(withNotice);
  assert.match(withNotice, /<p[^>]*>CATCHCARD DETAIL(?:<!-- -->)?<\/p><h2 id="catch-detail-title">캐치카드 상세<\/h2>/, "머리말은 「CATCHCARD DETAIL」과 「캐치카드 상세」다(#677)");
  const closeAt = withNotice.indexOf(">닫기</button>");
  const noticeAt = withNotice.indexOf('data-test="modal-reauth"');
  const contentAt = withNotice.indexOf("작성자 설명") === -1 ? withNotice.indexOf("</dialog>") : withNotice.indexOf("작성자 설명");
  assert.ok(closeAt > 0 && noticeAt > closeAt, "안내는 닫기 다음에 온다");
  assert.ok(noticeAt < contentAt, "안내는 상세 본문보다 앞(머리말 안)에 온다");
  assert.equal((withNotice.match(/data-test="modal-reauth"/g) ?? []).length, 1);

  const without = render(undefined);
  heading(without);
  assert.doesNotMatch(without, /modal-reauth/);
  assert.match(without, />닫기<\/button><\/div>/, "안내가 없으면 닫기 뒤에 빈 자리를 두지 않는다");
});

// #635(2026-11-23·24 팀장 결정): 상세는 기록 칸·쓰기 칸 두 구역과 결정 줄이다. 구역 이름은 낭독기에만 읽히고, 확인 표지·「현재 확인 상태」·「내용 확인」은 없다.
// 이 검사는 마크업과 글을 본다. 두 칸 배치·따로 스크롤·초점 테두리는 브라우저에서 확인한다.
// 먼저 정한 실패 조건: 구역 이름이 화면 글자로 보임, 질문·작성자 설명이 기록 칸에 들어감, 확인 표지가 목록·상세에 남음,
// 실제 자료 상세에 「확인과 공개 선택은 별도입니다.」가 남음, 근거 링크의 읽히는 이름이 바뀜, 불러오는 중에 결정 자리가 그려짐.
const liveItem = { ...previewCatches[0], sourceMode: "LIVE" };
const detailProps = (item, extra = {}) => ({
  dataMode: "api", items: [item], detailItem: item, selectedId: item.catchId, repositories: [], repositoryId: "",
  listState: "ready", detailState: "ready", repositoryManagement: null,
  descriptionEditor: createElement("section", { "data-testid": "catch-author-description" }, "편집 자리"),
  detailActions: createElement("section", { "data-testid": "catch-actions" }, "결정 자리"), ...extra,
});
const dialogOf = (props) => renderToStaticMarkup(createElement(AssetsView, props)).match(/<dialog\b[\s\S]*?<\/dialog>/)?.[0]
  ?? assert.fail("Catch 상세가 렌더링되어야 한다");

test("#635 상세는 「Catch 기록과 초안」·「질문과 작성자 설명」 두 구역이고 이름은 aria-label로만 있다", () => {
  const dialog = dialogOf(detailProps(previewCatches[0]));
  const readAt = dialog.indexOf('<section aria-label="캐치카드 기록과 초안">');
  const writeAt = dialog.indexOf('<section aria-label="질문과 작성자 설명">');
  const actionsAt = dialog.indexOf('data-testid="catch-actions"');
  assert.ok(readAt > 0 && writeAt > readAt && actionsAt > writeAt, `${readAt} ${writeAt} ${actionsAt}`);
  const read = dialog.slice(readAt, writeAt);
  const write = dialog.slice(writeAt, actionsAt);
  for (const needle of ["<h3>작업에서 확인된 사실</h3>", "<h3>나의 기여</h3>", "<h3>근거</h3>", "<h3>캐치카드 설명 초안</h3>"]) assert.ok(read.includes(needle), needle);
  assert.doesNotMatch(read, /생각해 볼 질문|catch-author-description/);
  assert.ok(write.includes("<h3>생각해 볼 질문") && write.includes('data-testid="catch-author-description"'));
  assert.doesNotMatch(write, /<h3>근거<\/h3>|캐치카드 설명 초안/);
  // 구역 이름은 속성에만 있고 화면 글자로는 없다. 넓은 화면 판정 전(서버 렌더)에는 기록 칸에 tabindex가 없다.
  assert.doesNotMatch(dialog.replace(/<[^>]*>/g, " "), /캐치카드 기록과 초안|질문과 작성자 설명/);
  assert.doesNotMatch(dialog, /tabindex/i);
});

test("#635 목록 카드와 상세에 확인 표지가 없고 공개·불일치·원본 보호 표지는 그대로다", () => {
  const shown = { ...previewCatches[0], confirmation: { workFactsConfirmed: true, contributionConfirmed: true },
    visibility: "PUBLIC", mismatch: true, restriction: "SOURCE_PRIVATE" };
  for (const item of [previewCatches[0], shown, { ...shown, confirmation: { workFactsConfirmed: true, contributionConfirmed: false } }]) {
    const html = renderToStaticMarkup(createElement(AssetsView, detailProps(item)));
    assert.doesNotMatch(html.replace(/<[^>]*>/g, " "), /확인 전|확인 완료|일부 확인/);
  }
  const badges = dialogOf(detailProps(shown)).match(/<div aria-label="캐치카드 상태">([\s\S]*?)<\/div>/)?.[1] ?? assert.fail("상태 표지가 있어야 한다");
  assert.equal(badges.replace(/<[^>]*>/g, "|"), "|공개 설정||불일치 표시됨||원본 비공개 · 외부 열람 제한|");
});

test("#635 실제 자료 상세에는 「확인과 공개 선택은 별도입니다.」가 없고, 합성·예시 자료 안내는 남는다", () => {
  const live = dialogOf(detailProps(liveItem));
  assert.doesNotMatch(live, /확인과 공개 선택은 별도입니다|합성 자료로 생성된|예시 자료입니다/);
  assert.ok(live.includes("사실과 다르면 불일치를 표시하거나 공개하지 마세요."));
  assert.ok(dialogOf(detailProps(previewCatches[0])).includes("<p>합성 자료로 생성된 캐치카드입니다. 실제 분석 결과와 구분해 확인해 주세요.</p>"));
  const preview = dialogOf({ ...detailProps(previewCatches[0]), dataMode: "preview", items: previewCatches, detailItem: undefined });
  assert.ok(preview.includes("<p>예시 자료입니다. 불일치·공개 설정은 바뀌지 않습니다.</p>"));
});

test("#635 근거 머리 줄은 「근거 n」·판본과 새 탭 링크 「원본 근거 열기」이고, 열 수 없는 근거는 주소를 글자로 보인다", () => {
  const [evidence] = liveItem.evidence;
  const linked = dialogOf(detailProps(liveItem));
  assert.ok(linked.includes(`<h4>근거 1</h4><span>판본 ${evidence.sourceRevision}</span>`));
  assert.ok(linked.includes(`<a href="${evidence.sourceUrl}" target="_blank" rel="noopener noreferrer">원본 근거 열기<span aria-hidden="true"> ↗</span></a>`));
  assert.doesNotMatch(linked, new RegExp(`<p>${evidence.sourceUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</p>`), "링크가 있으면 주소 글자는 없다");
  const mock = dialogOf(detailProps(previewCatches[0]));
  assert.ok(mock.includes(`<h4>근거 1</h4><span>가상 근거 주소 · 외부 연결 없음 · 판본 ${evidence.sourceRevision}</span>`));
  assert.ok(mock.includes(`<p>${evidence.sourceUrl}</p>`));
  assert.doesNotMatch(mock, /원본 근거 열기/);
  // 위험한 주소(자격 증명이 든 주소)는 실제 자료여도 링크로 만들지 않는다.
  const unsafe = { ...liveItem, evidence: [{ ...evidence, sourceUrl: "https://user:pass@example.invalid/x" }] };
  assert.doesNotMatch(dialogOf(detailProps(unsafe)), /원본 근거 열기/);
});

test("#635 생각해 볼 질문은 질문마다 목록 항목 하나이고, 불러오는 중·실패 상세에는 결정 자리 없이 [목록으로 돌아가기]만 있다", () => {
  const dialog = dialogOf(detailProps(previewCatches[0]));
  assert.equal((dialog.slice(dialog.indexOf("<h3>생각해 볼 질문")).match(/<li>/g) ?? []).length, previewCatches[0].reflection.questions.length);
  for (const detailState of ["loading", "error"]) {
    const waiting = dialogOf(detailProps(previewCatches[0], { detailState }));
    assert.doesNotMatch(waiting, /catch-actions|catch-author-description|aria-label="캐치카드 기록과 초안"/, detailState);
    assert.match(waiting, />목록으로 돌아가기<\/button>/);
  }
});

const listCards = (html) => html.match(/<ul[^>]*>([\s\S]*?)<\/ul>/)[1].split(/(?=<li[ >])/).filter(Boolean);

test("#686 저장소가 번갈아 나와도 제목 줄 없이 서버 순서대로 카드만 놓이고, 카드마다 저장소 이름·제한 표지가 있다", () => {
  const items = ["a", "b", "a", "c"].map((repositoryId, index) => ({
    ...previewCatches[0], catchId: `ordered-${index}`, repositoryId,
    mismatch: true, restriction: "SOURCE_PRIVATE",
  }));
  const html = renderToStaticMarkup(createElement(AssetsView, {
    dataMode: "api", items,
    repositories: [{ repositoryId: "a", name: "org/repository-a" }, { repositoryId: "b", name: "org/repository-b" }],
    repositoryId: "", visibility: "", listState: "ready", detailState: "ready", selectedId: null,
    repositoryManagement: null, hasMore: true, moreState: "idle",
  }));
  const cards = listCards(html);
  // 목록 안에는 카드 항목만 있다. 목록 항목이 아닌 저장소 제목 줄이 끼면 axe 목록 규칙 위반이다.
  assert.equal(cards.length, 4);
  assert.doesNotMatch(html, /role="presentation"|catch-folder-heading/);
  assert.deepEqual(cards.map((card) => card.match(/data-catch-id="([^"]+)"/)[1]), ["ordered-0", "ordered-1", "ordered-2", "ordered-3"]);
  // 저장소 이름은 카드 안 첫 글이다. 이름을 아직 못 받은 저장소는 기존 문구 그대로다.
  assert.deepEqual(cards.map((card) => card.match(/<p[^>]*>([^<]*)<\/p>/)[1]),
    ["org/repository-a", "org/repository-b", "org/repository-a", "저장소 정보 없음"]);
  for (const card of cards) {
    assert.match(card, /원본 비공개 · 외부 열람 제한/);
    assert.match(card, /불일치 표시됨/);
  }
  assert.match(html, /더 보기/);
});

test("#686 제목 없는 카드만 data-untitled이고, 작업 사실 첫 줄은 제목·버튼 이름이 아닌 문단이다", () => {
  const fact = "PR #41, 상태 병합됨";
  const untitled = { ...previewCatches[0], catchId: "no-title", title: null, workFacts: [fact, "둘째 사실"] };
  const titled = { ...previewCatches[0], catchId: "with-title", title: "제목 있는 캐치카드", workFacts: [fact] };
  const [first, second] = listCards(listMarkup({ items: [untitled, titled] }));
  assert.match(first, /^<li[^>]*data-untitled=""/);
  assert.doesNotMatch(first, /<h\d/);
  assert.match(first, /<p[^>]*>PR #41, 상태 병합됨<\/p>/);
  assert.doesNotMatch(first, /둘째 사실/);
  // 여는 버튼의 이름은 「상세 보기」뿐이라 작업 사실이 제목처럼 읽히지 않는다.
  assert.deepEqual([...first.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => m[1]), ["상세 보기 ↗"]);
  assert.match(second, /^<li(?![^>]*data-untitled)/);
  assert.match(second, /<h3><button[^>]*><span class="titleClamp">제목 있는 캐치카드<\/span><\/button><\/h3>/);
});

test("#686 정확히 760px에서 모바일·PC 규칙이 겹치지 않고, PC에서는 제목 없는 카드에만 작업 사실 첫 줄을 보인다", () => {
  const css = readFileSync(cssUrl, "utf8").replace(/\r\n/g, "\n");
  assert.doesNotMatch(css, /max-width:\s*760px/, "모바일 규칙은 760px 미만에서 끝난다");
  assert.match(css, /@media \(max-width: 759\.98px\) \{/);
  const pc = css.slice(css.indexOf("@media (min-width: 760px) {"));
  assert.match(pc, /\n  \.card \.summary \{ display: none; \}/);
  assert.match(pc, /\n  \.card\[data-untitled\] \.summary \{[^}]*font-weight: 400;/);
  assert.match(pc, /\n  \.card \.repository \{ order: 0;/);
  assert.doesNotMatch(css, /folderHeading/);
});
