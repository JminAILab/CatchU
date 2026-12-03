"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { readApiResponse } from "../../lib/api-response";
import { AssetsConnected, type RepositoryManagementBindings } from "./assets-connected";
import { createAuthorDescriptionApi } from "./author-description-api";
import { createCatchApi } from "./catch-api";
import { previewCatches, previewRepositories } from "./fixtures";
import type { CatchAsset } from "./types";
import styles from "./assets.module.css";

// 합성 응답을 API 경계로 전달하는 개발 도구. 인증·실제 서버 연결을 가장하지 않는다.

/**
 * 다음 합성 응답을 정하는 검증 설정(#666). 새로고침 없이 바꿀 수 있어 열어 둔 Catch와 저장 실패 상태가 그대로 남는다.
 * 처음 값은 주소의 `failure` 매개변수다. 그 뒤로는 상세 창 머리말의 「검증용 응답 설정」에서만 바뀐다.
 * 이 설정은 이 미리보기의 메모리 응답에만 쓰이고 실제 API를 부르지 않는다. 초점을 옮기는 일도 하지 않는다.
 */
const RESPONSE_MODES = [
  ["success", "성공"],
  ["detail", "상세 조회·저장 실패"],
  ["save", "저장 실패"],
  ["all", "모두 실패(목록 포함)"],
  ["login", "작성자 설명 저장의 로그인 만료"],
  ["description", "작성자 설명 조회 실패"],
] as const;
type ResponseMode = (typeof RESPONSE_MODES)[number][0];
/** 상세·작성자 설명 조회가 돌려주는 내용의 길이(#667). `short`는 다시 읽은 뒤 내용이 짧아진 경우를 만든다. */
const CONTENT_LENGTHS = [
  ["full", "그대로"],
  ["short", "짧게(사실·근거·질문 하나씩, 작성자 설명 없음)"],
] as const;
type ContentLength = (typeof CONTENT_LENGTHS)[number][0];
type ResponseSettings = { mode: ResponseMode; content: ContentLength; catchDelayMs: number; descriptionDelayMs: number };
const DEFAULT_DELAY_MS = 180;
const MAX_DELAY_MS = 20000;
const defaultSettings: ResponseSettings = { mode: "success", content: "full", catchDelayMs: DEFAULT_DELAY_MS, descriptionDelayMs: DEFAULT_DELAY_MS };
function initialSettings(): ResponseSettings {
  if (typeof window === "undefined") return defaultSettings;
  const requested = new URLSearchParams(window.location.search).get("failure");
  const mode = RESPONSE_MODES.find(([value]) => value === requested)?.[0] ?? "success";
  return { ...defaultSettings, mode };
}
let settings = initialSettings();
const settingsListeners = new Set<() => void>();
function changeSettings(patch: Partial<ResponseSettings>) {
  settings = { ...settings, ...patch };
  settingsListeners.forEach((listener) => listener());
}
function subscribeSettings(listener: () => void) {
  settingsListeners.add(listener);
  return () => { settingsListeners.delete(listener); };
}
/** 지연 입력을 0~20초로 맞춘다. 숫자가 아니면 기본값이다. */
function parseDelay(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(MAX_DELAY_MS, Math.max(0, Math.round(parsed))) : DEFAULT_DELAY_MS;
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const records = new Map(previewCatches.map((item) => [item.catchId, structuredClone(item)]));
// 「다시 볼 곳」 칸 확인용 합성 사실(#635). 고정 자료는 다른 미리보기도 쓰므로 이 화면의 사본 첫 Catch에만 넣는다. 합성 자료라 커밋은 링크가 아니라 글자로 보인다.
records.set(previewCatches[0].catchId, { ...structuredClone(previewCatches[0]), revisitFacts: [
  { kind: "REWORKED_LINES", paths: ["src/errors/error-response.ts"], commits: ["4f1c9a2e7b3d5c8a1f6e0b9d2c4a7e5f3b8d1c06", "a7d3e5f1c9b2d4e6f8a0c1b3d5e7f9a2c4b6d8e0"] },
  { kind: "TEST_FILES_PRESENT", paths: ["test/errors/error-response.test.ts"], commits: ["c2e4f6a8b0d1e3f5a7c9b2d4e6f8a0c1e3b5d7f9"] },
] });
/** 상세 조회 응답만 짧게 줄인 사본. 메모리의 합성 자료와 목록·저장 응답은 그대로다. */
function shortened(item: CatchAsset): CatchAsset {
  return {
    ...item, workFacts: item.workFacts.slice(0, 1), revisitFacts: [],
    evidence: item.evidence.slice(0, 1).map((evidence) => ({ ...evidence, representedFacts: evidence.representedFacts.slice(0, 1), coverageLimits: [] })),
    reflection: { ...item.reflection, questions: item.reflection.questions.slice(0, 1) },
  };
}
const api = createCatchApi(async (path, options) => {
  // 요청을 받을 때의 설정으로 응답한다. 기다리는 동안 설정을 바꿔도 이미 보낸 요청의 결과는 바뀌지 않는다.
  const { mode, content, catchDelayMs } = settings;
  await wait(path.startsWith("/catches?") ? DEFAULT_DELAY_MS : catchDelayMs);
  if (mode === "all" || (mode === "detail" && !path.startsWith("/catches?"))) {
    return readApiResponse(Response.json({ code: "INTERNAL_ERROR", message: "모의 오류" }, { status: 500 }));
  }
  const url = new URL(path, "https://fixture.invalid");
  if (options.method === "PUT") {
    if (mode === "save") return readApiResponse(Response.json({ code: "INTERNAL_ERROR", message: "모의 저장 실패" }, { status: 500 }));
    const parts = url.pathname.split("/");
    const catchId = decodeURIComponent(parts[2]);
    const current = records.get(catchId);
    if (!current) return readApiResponse(Response.json({ code: "RESOURCE_UNAVAILABLE", message: "열 수 없음" }, { status: 404 }));
    if (parts[3] === "visibility" && options.body?.visibility === "PUBLIC") {
      if (!current.confirmation.workFactsConfirmed || !current.confirmation.contributionConfirmed)
        return readApiResponse(Response.json({ code: "CONFIRMATION_REQUIRED", message: "확인 필요" }, { status: 409 }));
      if (current.restriction === "SOURCE_PRIVATE")
        return readApiResponse(Response.json({ code: "SOURCE_RESTRICTED", message: "보호됨" }, { status: 409 }));
    }
    const updated = parts[3] === "confirmation" ? { ...current, confirmation: { workFactsConfirmed: true, contributionConfirmed: true } }
      : parts[3] === "mismatch" ? { ...current, mismatch: options.body?.mismatch === true }
      : { ...current, visibility: options.body?.visibility === "PUBLIC" ? "PUBLIC" as const : "PRIVATE" as const };
    records.set(catchId, updated);
    return readApiResponse(Response.json(updated));
  }
  if (url.pathname === "/catches") {
    // 저장소·작성자 설명 조건은 api처럼 서버 쪽에서 거른다(새 Catch C1). 커서는 이 모의 응답에서만 쓰는 값이다.
    const authorDescription = url.searchParams.get("authorDescription");
    const filtered = [...records.values()].filter((item) => (!url.searchParams.get("repositoryId") || item.repositoryId === url.searchParams.get("repositoryId"))
      && (authorDescription === null || item.hasAuthorDescription === (authorDescription === "written")));
    const offset = url.searchParams.get("cursor") === "mock-next-page" ? 2 : 0;
    return readApiResponse(Response.json({
      items: filtered.slice(offset, offset + 2),
      page: { nextCursor: offset === 0 && filtered.length > 2 ? "mock-next-page" : null },
    }));
  }
  const item = records.get(decodeURIComponent(url.pathname.split("/").at(-1) ?? ""));
  return readApiResponse(item ? Response.json(content === "short" ? shortened(item) : item)
    : Response.json({ code: "RESOURCE_UNAVAILABLE", message: "열 수 없음" }, { status: 404 }));
});

// 작성자 설명 편집 확인용 합성 설명(#634). 첫 Catch는 옛 칸 제목으로 쓴 글, 둘째는 칸 제목 없는 옛 자유 글, 나머지는 설명이 없다.
const descriptions = new Map<string, string>([
  [previewCatches[0].catchId, "【이 작업에서 정한 것】\n[합성] 오류 종류별로 응답을 나누기로 했다.\n\n【맡은 부분】\n[합성] 오류 응답 분기와 그 검사\n\n"
    + "【어떻게 확인했나·결과】\n[합성] 분기별 검사 두 개로 확인했다."],
  [previewCatches[1].catchId, "[합성] 칸 제목 없이 쓴 옛 설명입니다."],
]);
const descriptionApi = createAuthorDescriptionApi(async (path, options = {}) => {
  const { mode, content, descriptionDelayMs } = settings;
  await wait(descriptionDelayMs);
  const catchId = decodeURIComponent(path.split("/")[2] ?? "");
  if (mode === "description" && options.method !== "PUT") return readApiResponse(Response.json({ code: "INTERNAL_ERROR", message: "모의 설명 조회 실패" }, { status: 500 }));
  if (options.method === "PUT") {
    if (mode === "save") return readApiResponse(Response.json({ code: "INTERNAL_ERROR", message: "모의 저장 실패" }, { status: 500 }));
    if (mode === "login") return readApiResponse(Response.json({ code: "AUTH_INVALID", message: "모의 로그인 만료" }, { status: 401 }));
    const body = options.body as { description?: unknown } | undefined;
    const value = typeof body?.description === "string" ? body.description : "";
    if (value.trim()) descriptions.set(catchId, value); else descriptions.delete(catchId);
  }
  // 짧게: 읽을 때만 설명이 없는 것으로 돌려준다. 저장해 둔 합성 설명은 지우지 않는다.
  const stored = content === "short" && options.method !== "PUT" ? null : descriptions.get(catchId) ?? null;
  return readApiResponse(Response.json({ authorDescription: stored, authorDescriptionUpdatedAt: stored === null ? null : new Date().toISOString() }));
});

/**
 * 내 자산 콜백(assets-connected.tsx의 RepositoryManagementBindings)을 확인하는 모의 저장소 관리(#687). 실제 영역은 /preview/repository-management에서 본다.
 * 앱처럼 [캐치카드 보기]는 모달 밖에 두고 onShowRepository만 부른다. 동의 모달은 열기 직전에 onOpen, 닫을 때(닫기 단추·Esc)마다 onClosed를 한 번 부른다.
 */
function ManagementPreview({ bindings }: { bindings: RepositoryManagementBindings }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
  function close() { setOpen(false); bindings.onClosed(); }
  return <section className={styles.managementPlaceholder} aria-label="모의 저장소 관리">
    <div><h2>저장소 관리 콜백 확인용</h2><p>실제 저장소 관리 화면은 /preview/repository-management에서 봅니다.</p>
      {previewRepositories.map((repo) => <p key={repo.repositoryId}><button type="button" className={styles.secondaryButton}
        onClick={() => bindings.onShowRepository(repo.repositoryId)}>{repo.name} 캐치카드 보기</button></p>)}
    </div>
    <button type="button" className={styles.secondaryButton} onClick={() => { bindings.onOpen(); setOpen(true); }}>동의 모달 열기 (모의)</button>
    {open && <dialog ref={dialog} className={styles.dialog} aria-label="모의 동의 모달" onCancel={(e) => { e.preventDefault(); close(); }}>
      <h2>모의 동의 모달</h2>
      <p>분석을 요청하지 않는 모의 모달입니다. 닫으면(닫기·Esc) 내 자산 목록을 다시 불러옵니다.</p>
      <button type="button" className={styles.primaryButton} onClick={close}>닫기</button>
    </dialog>}
  </section>;
}

/**
 * 상세 창 머리말에 넣는 검증용 응답 설정(#666). 접어 둔 채로 시작한다. 조건을 먼저 정하고 [다시 불러오기]나 전환 단추는 사람이 직접 누른다.
 * 설정을 바꿔도 요청을 보내거나 초점을 옮기지 않는다.
 */
function ResponseSettingsPanel() {
  const current = useSyncExternalStore(subscribeSettings, () => settings, () => defaultSettings);
  const label = RESPONSE_MODES.find(([value]) => value === current.mode)?.[1] ?? "";
  return <details className={styles.previewTools} data-testid="preview-response-settings">
    <summary>검증용 응답 설정(합성 미리보기 전용): {label} · 캐치카드 {current.catchDelayMs}ms · 설명 {current.descriptionDelayMs}ms</summary>
    <div className={styles.previewToolsFields}>
      <label>다음 응답
        <select value={current.mode} data-testid="preview-response-mode"
          onChange={(event) => changeSettings({ mode: event.target.value as ResponseMode })}>
          {RESPONSE_MODES.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>
      <label>상세 내용 길이
        <select value={current.content} data-testid="preview-content-length"
          onChange={(event) => changeSettings({ content: event.target.value as ContentLength })}>
          {CONTENT_LENGTHS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>
      <label>캐치카드 상세·저장 응답 지연(ms)
        <input type="number" min={0} max={MAX_DELAY_MS} step={100} value={current.catchDelayMs} data-testid="preview-catch-delay"
          onChange={(event) => changeSettings({ catchDelayMs: parseDelay(event.target.value) })} />
      </label>
      <label>작성자 설명 응답 지연(ms)
        <input type="number" min={0} max={MAX_DELAY_MS} step={100} value={current.descriptionDelayMs} data-testid="preview-description-delay"
          onChange={(event) => changeSettings({ descriptionDelayMs: parseDelay(event.target.value) })} />
      </label>
    </div>
    <p>다음에 보내는 요청부터 적용됩니다. 이미 보낸 요청의 결과는 바뀌지 않습니다. 새로고침하면 주소의 failure 값으로 돌아갑니다.</p>
  </details>;
}

/** 주소에 `editor=off`가 있으면 작성자 설명 편집기 없이 조립한다(#667: 편집기가 없는 상세의 스크롤 위치 확인). */
function subscribeNothing() { return () => {}; }
function editorOff() { return new URLSearchParams(window.location.search).get("editor") === "off"; }

export function AssetsApiPreview() {
  const withoutEditor = useSyncExternalStore(subscribeNothing, editorOff, () => false);
  return <div className={`${styles.preview} ${styles.standalonePreview}`}>
    <aside className={styles.previewToolbar}><div><strong>내 자산 API 연결 동작 · 모의 응답</strong>
      <p>자료와 응답은 모두 예시입니다. 실제 로그인·API·DB 연결 검증 화면이 아닙니다.</p>
      <p>조회 실패는 failure=all, 상세 실패는 failure=detail, 저장 실패는 failure=save로 확인합니다. 작성자 설명 저장의 로그인 만료는 failure=login, 작성자 설명 조회 실패는 failure=description입니다.
        editor=off를 붙이면 작성자 설명 편집기 없이 엽니다.
        저장은 메모리의 합성 자료에만 적용되고 새로고침하면 초기화됩니다.</p>
      <p>캐치카드 상세 창 머리말의 「검증용 응답 설정」에서 새로고침 없이 다음 응답과 응답 지연을 바꿀 수 있습니다.</p></div></aside>
    <AssetsConnected api={api} descriptionApi={withoutEditor ? undefined : descriptionApi} repositories={previewRepositories}
      repositoryManagement={(bindings) => <ManagementPreview bindings={bindings} />}
      detailTools={<ResponseSettingsPanel />} />
  </div>;
}

