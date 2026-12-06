// 새 Catch NC1 — GitHub 링크 이름(`src/lib/github-link-name.ts`, GithubLinkName)과 링크 요소(`github-link.tsx`, GithubLink) 시험.
//
// 먼저 정한 시나리오·기대 결과·실패 조건(US2.2·US2.3 수락 기준, BR2.1~BR2.8·BR3.1, 보안 설계 1.2·1.3, NFR5.2~NFR5.4, Unit 시험 안내 「실패 조건」 링크 이름).
// 세부 시험 코드는 구현 뒤 쓴다.
//
// - 기대: 표의 꼴과 정확히 맞는 주소만 「파일 · 줄 · 판본」·「경로 끝 · 판본」·「커밋」·「바뀐 줄 n–m」·「PR #n」 이름이고, 다른 저장소면 앞에 그 저장소가 붙는다.
//         (#672) 커밋 링크와 커밋 화면 바뀐 줄 링크의 이름에는 커밋 식별값이 없다. 파일·폴더 링크의 「판본 …」은 남는다.
//         질의는 이름에서 무시하고 링크 대상에는 남는다. 경로는 마디마다 풀어 이름에만 쓰고, 풀리지 않는 마디는 원문이며, 제어·서식 문자는 이름에서 지운다.
//         링크 요소의 href·title은 원래 주소이고 새 탭 속성과 숨은 「(새 탭)」이 있다.
//         (#634) 편집 화면 링크 목록과 링크 모으기는 없앴다. 면접관 화면이 링크를 찾는 `splitGithubLinks`로 글 속 주소의 범위를 본다.
// - 실패 조건: 이름이 원래 주소와 다른 곳을 가리킴(다른 저장소인데 앞붙임 없음), 이름에 제어·방향 바꿈 문자가 보임, 포트·표 밖 꼴 주소가 이름으로 바뀜,
//         링크 대상에서 질의가 빠짐, 이름 계산이 입력 글을 바꿈, 커밋 링크 이름에 커밋 식별값이 보임(#672).
//
// GitHub 주소는 모두 합성(`o/r`, `other/lib`)이고 네트워크를 쓰지 않는다. 링크 요소는 서버 렌더링으로만 본다.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { evidenceRepositoryOf, githubLinkName, isOwnCommitLink, ownCommitsOf } from "../src/lib/github-link-name.ts";
import { splitGithubLinks } from "../src/lib/github-source-url.ts";

/** 면접관 화면(사본 보기)이 글에서 링크로 고르는 주소들. */
const linksIn = (text) => splitGithubLinks(text).filter((segment) => segment.kind === "link").map((segment) => segment.url);

const srcUrl = new URL("../src/", import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const candidates = (base) => [".tsx", ".ts"].map((ext) => new URL(base.href + ext)).find((candidate) => existsSync(candidate));
    if (specifier.startsWith("@/")) return { url: candidates(new URL(specifier.slice(2), srcUrl)).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".module.css")) return { format: "module", shortCircuit: true, source: "export default {};" };
    if (url.endsWith(".tsx")) {
      return {
        format: "module", shortCircuit: true,
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
        }).outputText,
      };
    }
    return nextLoad(url, context);
  },
});
const { GithubLink } = await import(new URL("../src/features/publications/github-link.tsx", import.meta.url).href);
hooks.deregister();

const FULL = "ba6bba8c" + "0123456789abcdef0123456789abcdef";
const name = (url, repository = "o/r") => githubLinkName(url, repository);

test("AC2.2.1 파일 줄 범위 링크는 「파일 이름 · L시작–끝 · 판본 앞 7자」다", () => {
  assert.equal(FULL.length, 40);
  assert.equal(name(`https://github.com/o/r/blob/${FULL}/src/CreateArticlePage.vue#L40-L58`), "CreateArticlePage.vue · L40–58 · 판본 ba6bba8");
});

test("한 줄 링크는 「L줄」이고 줄 없는 파일 링크는 「경로 끝 이름 · 판본」이며 PR 링크는 「PR #번호」, 커밋 링크는 식별값 없이 「커밋」이다(#672)", () => {
  assert.equal(name("https://github.com/o/r/blob/ba6bba8/a.ts#L3"), "a.ts · L3 · 판본 ba6bba8");
  assert.equal(name("https://github.com/o/r/blob/BA6BBA8/a.ts"), "a.ts · 판본 ba6bba8");
  assert.equal(name("https://github.com/o/r/pull/12"), "PR #12");
  assert.equal(name(`https://github.com/o/r/commit/${FULL.toUpperCase()}`), "커밋");
  assert.equal(name("https://github.com/o/r/commit/ba6bba8"), "커밋", "7자 식별값");
});

test("AC2.2.2 판본 자리가 16진수 7~40자가 아니면 브랜치 이름이다(폴더 링크 포함)", () => {
  assert.equal(name("https://github.com/o/r/blob/main/src"), "src · 브랜치 main");
  assert.equal(name("https://github.com/o/r/tree/main/src/lib"), "lib · 브랜치 main");
  assert.equal(name("https://github.com/o/r/blob/abc/a.ts"), "a.ts · 브랜치 abc", "16진수지만 7자 미만");
  assert.equal(name(`https://github.com/o/r/blob/${FULL}0/a.ts`), `a.ts · 브랜치 ${FULL}0`, "41자");
  // 브랜치 이름에 `/`가 들면 첫 마디만 브랜치로 보인다(BR2.2 한계). 링크 대상은 원래 주소다.
  assert.equal(name("https://github.com/o/r/blob/feature/x/a.ts"), "a.ts · 브랜치 feature");
});

test("AC2.2.3 근거 저장소와 다른 저장소의 링크는 앞에 「소유자/저장소 · 」를 붙이고, 대소문자만 다르면 붙이지 않는다", () => {
  assert.equal(name("https://github.com/other/lib/commit/1a2b3c4d5e6f"), "other/lib · 커밋");
  assert.equal(name("https://github.com/O/R/pull/1", "o/r"), "PR #1");
  assert.equal(name("https://github.com/o/r/pull/1", "O/R"), "PR #1");
  // 근거 저장소를 모르면(근거에 GitHub 주소가 없음) 붙이지 않는다.
  assert.equal(name("https://github.com/other/lib/pull/1", null), "PR #1");
});

test("AC2.2.4 질의는 이름에서 무시하고, 링크 요소의 대상에는 ?plain=1이 그대로 남는다", () => {
  const url = "https://github.com/o/r/blob/ba6bba8/a.ts?plain=1#L3";
  assert.equal(name(url), "a.ts · L3 · 판본 ba6bba8");
  const html = renderToStaticMarkup(createElement(GithubLink, { url, evidenceRepository: "o/r" }));
  assert.ok(html.includes(`href="${url}"`));
  assert.ok(html.includes(`title="${url}"`));
});

test("AC2.2.5 풀리지 않는 퍼센트 인코딩 마디는 원문 그대로 이름에 보인다", () => {
  assert.equal(name("https://github.com/o/r/blob/ba6bba8/src/%E0%A4.ts#L3"), "%E0%A4.ts · L3 · 판본 ba6bba8");
});

test("AC2.2.6 퍼센트 인코딩된 한글 경로는 이름에 한글로 풀리고 링크 대상은 인코딩된 그대로다", () => {
  const url = "https://github.com/o/r/blob/ba6bba8/src/%ED%95%9C%EA%B8%80.ts#L3";
  assert.equal(name(url), "한글.ts · L3 · 판본 ba6bba8");
  assert.ok(renderToStaticMarkup(createElement(GithubLink, { url, evidenceRepository: "o/r" })).includes(`href="${url}"`));
});

test("AC2.2.8 풀면 제어·영폭·방향 바꿈 문자가 나오는 경로와 저장소 이름에서 그 글자를 지운다", () => {
  const leaf = name("https://github.com/o/r/blob/ba6bba8/a%0Ab%09c%E2%80%AEd%E2%80%8Be%EF%BB%BF%E2%81%A6.ts");
  assert.equal(leaf, "abcde.ts · 판본 ba6bba8");
  assert.doesNotMatch(leaf, /[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/);
  assert.equal(name("https://github.com/ev%E2%80%AEil/lib%0A/pull/1"), "evil/lib · PR #1");
  // 풀어서 지운 뒤 이름이 비면 주소 전체다.
  assert.equal(name("https://github.com/o/r/blob/ba6bba8/%E2%80%AE"), "https://github.com/o/r/blob/ba6bba8/%E2%80%AE");
});

test("표의 꼴과 맞지 않는 주소(다른 조각·뒤 경로·경로 없는 tree·다른 종류)는 주소 전체다", () => {
  for (const url of [
    "https://github.com/o/r/blob/ba6bba8/a.ts#L10C2", "https://github.com/o/r/blob/ba6bba8/README.md#readme",
    "https://github.com/o/r/pull/12/files", "https://github.com/o/r/pull/12#issuecomment-1", "https://github.com/o/r/pull/abc",
    "https://github.com/o/r/commit/ba6bba8/x", "https://github.com/o/r/commit/ba6bba8#diff-1", "https://github.com/o/r/tree/main",
    "https://github.com/o/r/tree/main/src#L3", "https://github.com/o/r/blob/ba6bba8", "https://github.com/o/r/issues/2",
    "https://github.com/o/r", "https://github.com", "https://github.com/o//blob/x/a.ts",
  ]) assert.equal(name(url), url, url);
});

// Step 15 확인 중 팀장 발견(2026-11-10): 커밋 화면에서 줄 번호를 눌러 얻는 바뀐 줄 주소도 이름으로 읽는다. 파일 이름은 주소에 없다.
const DIFF = "#diff-" + "a".repeat(64);
const COMMIT = "https://github.com/o/r/commit/087400133eaaacea31ff8d687f4d7a7a9c5fc359";

test("커밋 화면 바뀐 줄 주소는 식별값 없이 「바뀐 줄 시작–끝」, 한 줄이면 「바뀐 줄 줄」, L 쪽은 「이전 줄」이다(#672)", () => {
  assert.equal(name(`${COMMIT}${DIFF}R16-R23`), "바뀐 줄 16–23");
  assert.equal(name(`${COMMIT}${DIFF}R16`), "바뀐 줄 16");
  assert.equal(name(`${COMMIT}${DIFF}L16-L23`), "이전 줄 16–23");
  assert.equal(name(`${COMMIT}${DIFF}L7`), "이전 줄 7");
  assert.equal(name(`${COMMIT}?w=1${DIFF}R16-R23`), "바뀐 줄 16–23", "질의는 이름에서 무시한다");
  assert.equal(name(`https://github.com/o/r/commit/ba6bba8${DIFF}R16`), "바뀐 줄 16", "7자 식별값");
  assert.deepEqual(linksIn(`${COMMIT}${DIFF}R16-R23 SET_TOKEN.ts 토큰 저장 순서`), [`${COMMIT}${DIFF}R16-R23`], "글 속 주소는 조각까지 한 링크다");
});

test("커밋 자리가 식별값 꼴(16진수 7~40자)이 아니면 지금처럼 「브랜치 …」를 앞에 둔다(#672 밖)", () => {
  assert.equal(name("https://github.com/o/r/commit/main"), "브랜치 main");
  assert.equal(name(`https://github.com/o/r/commit/main${DIFF}R16`), "브랜치 main · 바뀐 줄 16");
  assert.equal(name("https://github.com/o/r/commit/abc123"), "브랜치 abc123", "16진수지만 7자 미만");
});

test("커밋 화면 주소라도 L·R이 섞인 범위, 줄 번호 없는 #diff-…, 64자가 아닌 파일 자리는 주소 전체다", () => {
  for (const url of [
    `${COMMIT}${DIFF}L16-R23`, `${COMMIT}${DIFF}`, `${COMMIT}#diff-${"a".repeat(63)}R16`,
    `${COMMIT}${DIFF}R16-R`, `${COMMIT}${DIFF}R16C2`, `${COMMIT}/x${DIFF}R16`,
  ]) assert.equal(name(url), url, url);
});

test("커밋 화면 바뀐 줄 주소도 다른 저장소면 앞에 「소유자/저장소 · 」를 붙이고 포트가 들면 주소 전체다", () => {
  assert.equal(name(`https://github.com/other/lib/commit/1a2b3c4d${DIFF}R5`), "other/lib · 바뀐 줄 5");
  const withPort = `https://github.com:8443/o/r/commit/1a2b3c4d${DIFF}R5`;
  assert.equal(name(withPort), withPort);
});

test("포트가 든 주소는 판별 규칙을 통과해도 이름으로 바꾸지 않고 주소 전체다", () => {
  for (const url of ["https://github.com:8443/o/r/blob/ba6bba8/a.ts#L3", "https://github.com:443/o/r/pull/1"]) {
    assert.equal(name(url), url, url);
  }
  // 판별 규칙을 통과하지 못한 값(http·계정 정보)은 이름을 만들지 않는다.
  for (const url of ["http://github.com/o/r/pull/1", "https://user@github.com/o/r/pull/1", "not a url"]) assert.equal(name(url), url, url);
});

test("근거 저장소는 GitHub 주소인 첫 근거 주소의 소유자/저장소이고, 없거나 읽을 수 없으면 null이다", () => {
  assert.equal(evidenceRepositoryOf(["https://example.invalid/x/y/pull/1", "https://github.com/O/R/commit/1", "https://github.com/a/b/pull/2"]), "O/R");
  assert.equal(evidenceRepositoryOf([]), null);
  assert.equal(evidenceRepositoryOf(["http://github.com/o/r/pull/1", "https://example.invalid/o/r"]), null);
  assert.equal(evidenceRepositoryOf(["https://github.com/o"]), null);
});

test("AC2.3.2 한글 파일 이름을 인코딩하지 않은 주소는 한글 앞에서 끊겨 폴더까지의 이름으로 보인다", () => {
  const [cut] = linksIn("https://github.com/o/r/blob/ba6bba8/src/한글.ts#L3");
  assert.equal(cut, "https://github.com/o/r/blob/ba6bba8/src/");
  assert.equal(name(cut), "src · 판본 ba6bba8");
});

test("AC2.2.10(앞부분) 링크 찾기와 이름 계산은 입력 글을 바꾸지 않는다", () => {
  const texts = Object.freeze(["https://github.com/o/r/blob/ba6bba8/a.ts?plain=1#L3 와 https://github.com/other/lib/pull/1"]);
  const before = texts[0];
  const links = linksIn(texts[0]);
  assert.equal(links.length, 2);
  for (const url of links) githubLinkName(url, "o/r");
  assert.equal(texts[0], before);
});

test("링크 요소: 이름 글자 뒤에 숨은 「(새 탭)」이 붙고 새 탭 속성·data-testid가 있으며 children을 주면 그것을 그린다", () => {
  const url = "https://github.com/o/r/pull/7";
  const html = renderToStaticMarkup(createElement(GithubLink, { url, evidenceRepository: "o/r" }));
  assert.equal(html, `<a href="${url}" target="_blank" rel="noopener noreferrer" title="${url}" data-testid="github-link">PR #7<span class="visually-hidden"> (새 탭)</span></a>`);
  const custom = renderToStaticMarkup(createElement(GithubLink, { url, evidenceRepository: null }, "다른 글"));
  assert.ok(custom.includes(">다른 글<span"));
});

// 새 Catch NC2 — 본인 커밋 표지 판정(`ownCommitsOf`·`isOwnCommitLink`, BR4.1~BR4.3, US7.1·US7.2).
//   먼저 정한 시나리오·기대 결과·실패 조건. 세부 시험 코드는 구현 뒤 쓴다.
//   - 기대: 본인 커밋 목록은 ownCommit이 true이고 커밋 주소(`/commit/<16진수 40자>`)인 근거만의 (저장소, 소문자 40자)이고 중복이 없다.
//           판정은 파일 줄·파일·폴더·커밋·커밋 화면 바뀐 줄 링크이고 판본이 16진수 7~40자일 때만 하며, 저장소가 대소문자 무시로 같고 식별값 앞부분이
//           맞는 본인 커밋이 정확히 하나면 참이다. 짧은 식별값 파일 줄(AC7.1.1), 대문자 40자 커밋(AC7.1.2), 저장소 대소문자 다름(AC7.1.5),
//           줄 범위 없는 파일(AC7.1.6)은 참. 다른 저장소의 같은 식별값(AC7.2.1), ownCommit 거짓 근거만 맞음(AC7.2.2), 7자 앞부분이 둘과 맞음(AC7.2.3),
//           사본 근거 밖 식별값(AC7.2.5), PR 링크·브랜치 판본·표 밖 꼴은 거짓.
//   - 실패 조건: 위의 거짓 사례가 참, 판정이 입력을 바꿈.
const OWN = FULL; // ba6bba8c…(40자)
const evidenceOf = (sourceUrl, ownCommit = true) => ({ sourceUrl, sourceRevision: "r", representedFacts: [], ownCommit });
const own = ownCommitsOf([evidenceOf(`https://github.com/o/r/commit/${OWN}`)]);

test("NC2 BR4.1 본인 커밋 목록은 ownCommit이 true이고 커밋 주소(40자)인 근거만의 (저장소, 소문자 식별값)이며 같은 것은 하나다", () => {
  const evidence = [
    evidenceOf(`https://github.com/o/r/commit/${OWN.toUpperCase()}`),
    evidenceOf(`https://github.com/O/R/commit/${OWN}`), // 대소문자만 다른 같은 저장소·식별값
    evidenceOf(`https://github.com/o/r/commit/${"c".repeat(40)}`, false),
    { sourceUrl: `https://github.com/o/r/commit/${"d".repeat(40)}`, sourceRevision: "r", representedFacts: [] }, // 옛 사본
    evidenceOf("https://github.com/o/r/pull/7"),
    evidenceOf(`https://github.com/o/r/blob/${"e".repeat(40)}/a.ts`),
    evidenceOf("https://github.com/o/r/commit/ba6bba8"),
    evidenceOf("http://github.com/o/r/commit/" + "f".repeat(40)),
  ];
  const frozen = Object.freeze(evidence.map((item) => Object.freeze({ ...item })));
  assert.deepEqual(ownCommitsOf(frozen), [{ repository: "o/r", commitId: OWN }]);
  assert.deepEqual(ownCommitsOf([]), []);
});

test("NC2 AC7.1.1·AC7.1.2·AC7.1.5·AC7.1.6 짧은 식별값 파일 줄, 대문자 40자 커밋, 저장소 대소문자 다름, 줄 범위 없는 파일, 바뀐 줄·폴더 링크는 표지가 붙는다", () => {
  for (const url of [
    "https://github.com/o/r/blob/ba6bba8/a.ts#L3",
    `https://github.com/o/r/commit/${OWN.toUpperCase()}`,
    "https://github.com/O/R/blob/ba6bba8/a.ts#L3",
    "https://github.com/o/r/blob/ba6bba8/a.ts",
    `https://github.com/o/r/commit/ba6bba8c${"#diff-" + "a".repeat(64)}R16-R23`,
    "https://github.com/o/r/tree/ba6bba8c01/src",
    "https://github.com/o/r/blob/ba6bba8/a.ts?plain=1#L3-L9",
  ]) assert.equal(isOwnCommitLink(url, own), true, url);
});

test("NC2 AC7.2.1·AC7.2.2·AC7.2.3·AC7.2.5 다른 저장소의 같은 식별값, ownCommit 거짓 근거만 맞음, 7자가 둘과 맞음, 근거 밖 식별값, PR·브랜치·표 밖 꼴은 거짓이다", () => {
  const twins = ownCommitsOf([evidenceOf(`https://github.com/o/r/commit/ba6bba8${"1".repeat(33)}`), evidenceOf(`https://github.com/o/r/commit/ba6bba8${"2".repeat(33)}`)]);
  assert.equal(twins.length, 2);
  const onlyFalse = ownCommitsOf([evidenceOf(`https://github.com/o/r/commit/${OWN}`, false)]);
  const cases = [
    ["https://github.com/other/lib/blob/ba6bba8/a.ts#L3", own, "AC7.2.1 다른 저장소"],
    ["https://github.com/o/r/blob/ba6bba8/a.ts#L3", onlyFalse, "AC7.2.2 ownCommit 거짓 근거만 맞음"],
    ["https://github.com/o/r/blob/ba6bba8/a.ts#L3", twins, "AC7.2.3 7자 앞부분이 둘과 맞음"],
    ["https://github.com/o/r/commit/1a2b3c4d5e6f", own, "AC7.2.5 사본 근거 밖 식별값"],
    ["https://github.com/o/r/pull/12", own, "PR 링크"],
    ["https://github.com/o/r/blob/main/a.ts", own, "브랜치 판본"],
    ["https://github.com/o/r/blob/ba6bba/a.ts", own, "6자 판본"],
    ["https://github.com/o/r/blob/ba6bba8/a.ts#L10C2", own, "표 밖 꼴(주소 전체로 보임)"],
    ["https://github.com/o/r/commit/ba6bba8/x", own, "커밋 뒤 경로"],
    ["https://github.com:8443/o/r/blob/ba6bba8/a.ts", own, "포트"],
    ["https://github.com/o/r/blob/ba6bba8/a.ts#L3", [], "본인 커밋 없음(옛 사본)"],
  ];
  for (const [url, commits, label] of cases) assert.equal(isOwnCommitLink(url, commits), false, label);
  assert.equal(isOwnCommitLink(`https://github.com/o/r/blob/ba6bba8${"1".repeat(33)}/a.ts`, twins), true, "더 길게 쓰면 하나와만 맞는다");
});
