// 내 자산 개발용 미리보기 두 곳의 저장소 관리 자리(#687). 개발 모드 전용 합성 화면이지만 개발자가 이 화면으로 내 자산 콜백을 확인하므로
// 지금 이름(「저장소 관리」·동의 모달)과 콜백 약속(assets-connected.tsx의 RepositoryManagementBindings)에 맞춘다.
// 기대: 두 미리보기의 보이는 글자와 접근성 이름에 「연결 관리」·「연동 예정」·「연결 전」이 없다.
//   /preview/assets의 자리는 보이는 글자와 구역 이름 모두로 「저장소 관리」 자리임을 알리고 실제 영역 주소를 알려 준다.
//   /preview/assets-connected의 모의 영역은 여는 단추가 모달을 열기 직전에 onOpen을 부르고, 닫기 단추·Esc는 각각 onClosed를 한 번 부른다.
//   모의 [캐치카드 보기]는 모달 밖에 있고 onShowRepository만 부른다.
// 실패 조건: 옛 이름이 남음, onOpen 없이 모달이 열림, 닫을 때 onClosed가 빠지거나 두 번 불림, [캐치카드 보기]가 모달 안에 있거나 onClosed를 함께 부름.
// DOM 없이 u7-hooks.mjs 하네스로 상태를 돌린다. 실제 dialog·Esc와 캐치카드 상세가 닫히고 목록이 걸러지는 모습은 브라우저에서 확인한다.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { createHookHarness } from "./u7-hooks.mjs";
import { previewRepositories } from "../src/features/assets/fixtures.ts";

const src = new URL("../src/", import.meta.url);
const navigationStub = `data:text/javascript,${encodeURIComponent('export const useSearchParams = () => new URLSearchParams(); export const usePathname = () => "/preview/assets";')}`;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const parent = context.parentURL ?? "";
    if (specifier === "next/navigation" && parent.endsWith("/assets-preview.tsx")) return { url: navigationStub, shortCircuit: true };
    // 모의 영역의 상태·효과는 하네스로 돌린다(하네스 밖에서는 React 그대로).
    if (specifier === "react" && parent.endsWith("/assets-api-preview.tsx")) return { url: new URL("./u7-hooks.mjs", import.meta.url).href, shortCircuit: true };
    if (specifier.startsWith("@/") || (specifier.startsWith(".") && parent.startsWith(src.href))) {
      const base = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : new URL(specifier, parent);
      for (const extension of ["", ".ts", ".tsx"]) {
        const candidate = new URL(base.href + extension);
        if (existsSync(candidate)) return { url: candidate.href, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "export default {};" };
    // 내 자산 조립(실제 상세·목록)은 이 시험의 대상이 아니다. 미리보기가 넘기는 저장소 관리 자리만 본다.
    if (url.endsWith("/assets-view.tsx")) {
      return { format: "module", shortCircuit: true, source: "export const AssetsView = () => null; export const parseAuthorDescriptionFilter = (v) => v; export const parseVisibilityFilter = (v) => v;" };
    }
    if (url.endsWith("/assets-connected.tsx")) {
      return { format: "module", shortCircuit: true, source: "export const AssetsConnected = (props) => props.repositoryManagement({ onOpen() {}, onClosed() {}, onShowRepository() {} });" };
    }
    if (!url.startsWith(src.href) || !url.endsWith(".tsx")) return next(url, context);
    let source = readFileSync(new URL(url), "utf8");
    // 제품 export를 늘리지 않고 시험에서만 모의 영역을 꺼낸다.
    if (url.endsWith("/assets-api-preview.tsx")) source += "\nexport { ManagementPreview };";
    return { format: "module", shortCircuit: true, source: ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
    }).outputText };
  },
});
const { AssetsPreview } = await import(new URL("features/assets/assets-preview.tsx", src).href);
const { AssetsApiPreview, ManagementPreview } = await import(new URL("features/assets/assets-api-preview.tsx", src).href);
hooks.deregister();

const OLD_NAMES = /연결 관리|연동 예정|연결 전/;
const elements = (tree) => (!tree || typeof tree !== "object" ? [] : Array.isArray(tree) ? tree.flatMap(elements) : [tree, ...elements(tree.props?.children)]);
const textOf = (tree) => renderToStaticMarkup(tree).replace(/<[^>]+>/g, "");
const find = (tree, type, text) => elements(tree).find((element) => element.type === type && (text === undefined || textOf(element).includes(text)));

test("/preview/assets: 저장소 관리 자리를 보이는 글자와 구역 이름 모두로 알리고 실제 영역 주소를 알려 준다", () => {
  const page = AssetsPreview();
  const slot = elements(page).find((element) => element.props?.repositoryManagement)?.props.repositoryManagement;
  assert.ok(slot, "저장소 관리 자리가 없다");
  const markup = renderToStaticMarkup(slot);
  assert.equal(slot.type, "section");
  assert.equal(slot.props["aria-label"], "저장소 관리 자리");
  assert.match(textOf(slot), /저장소 관리 자리/);
  assert.match(textOf(slot), /실제 영역은 \/preview\/repository-management에서 봅니다/);
  assert.doesNotMatch(markup, OLD_NAMES, "자리 안내에 옛 이름이 남아 있다");
  assert.doesNotMatch(renderToStaticMarkup(page), OLD_NAMES, "미리보기 도구 글자에 옛 이름이 남아 있다");
});

test("/preview/assets-connected: 모의 영역은 지금 이름을 쓰고 옛 이름이 없다", () => {
  const page = renderToStaticMarkup(createElement(AssetsApiPreview));
  assert.match(page, /<section[^>]*aria-label="모의 저장소 관리"[^>]*><div><h2>저장소 관리 콜백 확인용<\/h2>/);
  assert.match(page, /실제 저장소 관리 화면은 \/preview\/repository-management에서 봅니다/);
  assert.match(page, /<button type="button"[^>]*>동의 모달 열기 \(모의\)<\/button>/);
  assert.doesNotMatch(page, OLD_NAMES, "닫힌 모의 영역과 미리보기 도구 글자에 옛 이름이 남아 있다");

  const view = createHookHarness(ManagementPreview, { bindings: { onOpen() {}, onClosed() {}, onShowRepository() {} } });
  find(view.render(), "button", "동의 모달 열기 (모의)").props.onClick();
  const opened = view.render();
  const dialog = find(opened, "dialog");
  assert.equal(dialog.props["aria-label"], "모의 동의 모달");
  assert.equal(find(dialog, "h2").props.children, "모의 동의 모달");
  assert.doesNotMatch(renderToStaticMarkup(opened), OLD_NAMES, "열린 모의 모달에 옛 이름이 남아 있다");
  view.dispose();
});

test("/preview/assets-connected: 여는 단추는 onOpen, 닫기 단추·Esc는 각각 onClosed 한 번, 모달 밖 [캐치카드 보기]는 onShowRepository만 부른다", () => {
  const log = [];
  let dialogWhenOpening = null;
  const view = createHookHarness(ManagementPreview, { bindings: {
    onOpen: () => { log.push("open"); dialogWhenOpening = find(view.render(), "dialog") ?? null; },
    onClosed: () => log.push("closed"),
    onShowRepository: (id) => log.push(`show:${id}`),
  } });
  let tree = view.render();
  view.effects();
  assert.equal(find(tree, "dialog"), undefined, "처음에는 모의 모달이 닫혀 있다");

  // 모달 밖의 [캐치카드 보기]: 저장소마다 하나씩, onShowRepository만 부른다.
  const shows = elements(tree).filter((element) => element.type === "button" && textOf(element).endsWith(" 캐치카드 보기"));
  assert.deepEqual(shows.map(textOf), previewRepositories.map((repo) => `${repo.name} 캐치카드 보기`));
  for (const button of shows) button.props.onClick();
  assert.deepEqual(log.splice(0), previewRepositories.map((repo) => `show:${repo.repositoryId}`), "onClosed를 함께 부르지 않는다");
  assert.equal(find(view.render(), "dialog"), undefined, "[캐치카드 보기]는 모달을 열지 않는다");

  // 열기: 모달을 열기 직전에 onOpen을 한 번 부른다(내 자산이 열린 캐치카드 상세를 먼저 닫는다).
  find(tree, "button", "동의 모달 열기 (모의)").props.onClick();
  assert.deepEqual(log.splice(0), ["open"]);
  assert.equal(dialogWhenOpening, null, "onOpen은 모달이 열리기 전에 불린다");
  tree = view.render();
  view.effects();
  const dialog = find(tree, "dialog");
  assert.ok(dialog, "모의 모달이 열리지 않았다");
  assert.ok(!elements(dialog).some((element) => textOf(element).includes("캐치카드 보기")), "[캐치카드 보기]는 모달 안에 없다");

  // 닫기 단추
  find(dialog, "button", "닫기").props.onClick();
  assert.deepEqual(log.splice(0), ["closed"]);
  tree = view.render();
  assert.equal(find(tree, "dialog"), undefined);

  // Esc: 브라우저 기본 닫기를 막고 같은 닫기로 한 번만 부른다.
  find(tree, "button", "동의 모달 열기 (모의)").props.onClick();
  assert.deepEqual(log.splice(0), ["open"]);
  let prevented = false;
  find(view.render(), "dialog").props.onCancel({ preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.deepEqual(log.splice(0), ["closed"]);
  assert.equal(find(view.render(), "dialog"), undefined);
  view.dispose();
});
