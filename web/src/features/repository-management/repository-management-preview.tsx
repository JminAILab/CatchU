"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { readApiResponse } from "../../lib/api-response";
import { createAnalysisRequestApi } from "../analysis-request/analysis-request-api";
import { AssetsConnected } from "../assets/assets-connected";
import { createCatchApi } from "../assets/catch-api";
import { previewCatches, previewRepositories } from "../assets/fixtures";
import { withRepositoryNameRefresh } from "../assets/repository-management-bindings";
import { createRepositoryOptionsStore } from "../assets/repository-options-store";
import { createRepositoryApi } from "./repository-api";
import { RepositoryManagement } from "./repository-management";
import styles from "./repository-management.module.css";

// 상태별 표시를 확인하는 개발 도구. 응답은 모두 합성이며 실제 로그인·API·분석 결과가 아니다.
const query = (name: string) => new URLSearchParams(window.location.search).get(name);
const scenario = () => query("scenario") ?? "normal";
/** 합성 응답 지연. 주소의 delay(밀리초, 최대 10초)로 늘려 다시 읽는 중·늦은 응답을 본다. */
function delay(fallback = 200) {
  const raw = query("delay");
  const value = raw === null ? fallback : Math.min(Math.max(0, Number(raw) || 0), 10_000);
  return new Promise((resolve) => setTimeout(resolve, value));
}
const json = (body: unknown, status = 200) => readApiResponse(Response.json(body, { status }));
const serverError = () => json({ code: "INTERNAL_ERROR", message: "모의 오류" }, 500);
const connectionRequired = () => json({ code: "GITHUB_CONNECTION_REQUIRED", message: "모의 거부" }, 403);

const repository = (ownerLogin: string, name: string, repositoryId = name) =>
  ({ repositoryId, ownerLogin, name, url: `https://example.invalid/${ownerLogin}/${name}`, allowedScopeRevision: "v1" });
const repositories = [
  ...previewRepositories.map((repo) => {
    const [ownerLogin, name] = repo.name.split("/");
    return repository(ownerLogin, name, repo.repositoryId);
  }),
  ...["queue-repo", "uncertain-repo", "apply-failed-repo", "recovering-repo", "failed-repo",
    "closed-deadline-repo", "closed-partial-repo", "closed-rejected-repo"].map((name) => repository("example-org", name)),
  // 등록만 하고 분석을 요청하지 않은 저장소(「분석 전」).
  ...["registered-repo", "new-repo", "data-service", "auth-service", "ui-kit"].map((name) => repository("example-org", name)),
];
/** scenario=many: 쪽 번호가 줄여 보이도록 「분석 전」 저장소를 더 둔다. */
const bulkRepositories = Array.from({ length: 200 }, (_, index) => repository("bulk-org", `bulk-${String(index + 1).padStart(3, "0")}`));

let minute = 0;
function status(repositoryId: string, processing: string, application: string, extra: Record<string, unknown> = {}) {
  minute += 1;
  const time = new Date(Date.UTC(2026, 8, 30, 3, minute)).toISOString();
  return {
    requestId: `req-${repositoryId}`, repositoryId, consentId: `consent-${repositoryId}`, attemptId: `attempt-${repositoryId}`,
    submittedAt: time, updatedAt: time, requestState: "ACCEPTED", lifecycle: application === "APPLIED" ? "CLOSED" : "ACTIVE", processing, application, sourceMode: "MOCK",
    eligibleCandidateCount: 0, registeredCatchIds: [], ownerResultsReady: false, retry: { allowed: false, reason: "IN_PROGRESS" }, failures: [],
    ownCommitObservation: "UNKNOWN", observedOwnCommitCount: null, collectionLimitNotes: [],
    ...extra,
  };
}
const APPLICATION_DEADLINE = { stage: "APPLICATION", code: "PROCESSING_DEADLINE_EXCEEDED", message: "정해진 시간 안에 결과를 반영하지 못했습니다." };
const catchIds = (repositoryId: string) => previewCatches.filter((item) => item.repositoryId === repositoryId).map((item) => item.catchId);
const analyses = [
  status("demo-api", "SUCCEEDED", "APPLIED", { registeredCatchIds: catchIds("demo-api"), ownerResultsReady: true, retry: { allowed: true, reason: "ANALYSIS_FINISHED" } }),
  status("demo-web", "PARTIAL_FAILED", "APPLIED", { registeredCatchIds: catchIds("demo-web"), ownerResultsReady: true, retry: { allowed: true, reason: "ANALYSIS_FINISHED" },
    failures: [{ stage: "DRAFT", code: "DRAFT_FAILED", message: "일부 후보의 설명 초안을 만들지 못했습니다." }] }),
  status("empty-repo", "EMPTY", "APPLIED", { ownerResultsReady: true, ownCommitObservation: "NONE", observedOwnCommitCount: 0, retry: { allowed: true, reason: "ANALYSIS_FINISHED" } }),
  status("queue-repo", "QUEUED", "NOT_READY"),
  status("uncertain-repo", "UNCERTAIN", "NOT_READY", { retry: { allowed: false, reason: "EXECUTION_UNCERTAIN" } }),
  status("apply-failed-repo", "SUCCEEDED", "APPLY_FAILED", { retry: { allowed: false, reason: "APPLICATION_UNRESOLVED" } }),
  status("recovering-repo", "SUCCEEDED", "RECOVERING", { retry: { allowed: false, reason: "APPLICATION_UNRESOLVED" } }),
  status("failed-repo", "FAILED", "APPLIED", { retry: { allowed: true, reason: "FAILURE_WITHOUT_RESULTS" },
    failures: [{ stage: "COLLECTION", code: "COLLECTION_FAILED", message: "저장소 기록을 읽지 못했습니다." }] }),
  status("missing-from-list", "SUCCEEDED", "APPLIED", { ownerResultsReady: true, retry: { allowed: true, reason: "ANALYSIS_FINISHED" } }),
  // #288 닫힌 반영 실패(합성). 반영 대기 중 처리 시한 초과 두 가지와, 시한 항목 없이 업무 거부로 닫힌 경우.
  status("closed-deadline-repo", "SUCCEEDED", "APPLY_FAILED", { lifecycle: "CLOSED", retry: { allowed: true, reason: "FAILURE_WITHOUT_RESULTS" },
    failures: [APPLICATION_DEADLINE] }),
  status("closed-partial-repo", "PARTIAL_FAILED", "APPLY_FAILED", { lifecycle: "CLOSED", retry: { allowed: true, reason: "FAILURE_WITHOUT_RESULTS" },
    failures: [{ stage: "DRAFT", code: "DRAFT_FAILED", message: "일부 후보의 설명 초안을 만들지 못했습니다." }, APPLICATION_DEADLINE] }),
  status("closed-rejected-repo", "SUCCEEDED", "APPLY_FAILED", { lifecycle: "CLOSED", retry: { allowed: true, reason: "FAILURE_WITHOUT_RESULTS" },
    failures: [{ stage: "APPLICATION", code: "CANDIDATE_REJECTED", message: "결과 반영에 실패했습니다." }] }),
];

/** list-403 계열: 등록 목록이 연결 필요(403)를 한 번 돌려준 뒤에만 /me가 바뀐 상태를 돌려준다(처음 /me는 연결됨). */
let listRejected = false;
function githubResponse(mode: string) {
  if (mode === "me-failed") return serverError();
  if (mode === "list-403-me-failed" && listRejected) return serverError();
  const state = mode === "disconnected" ? "DISCONNECTED" : mode === "reauth" || (mode === "list-403" && listRejected) ? "REAUTH_REQUIRED" : "CONNECTED";
  return json({ memberId: "preview-member", profile: {}, github: { state, accountLogin: state === "DISCONNECTED" ? null : "example-org" } });
}

const repositoryApi = createRepositoryApi(async (path, request) => {
  await delay();
  const mode = scenario();
  const url = new URL(path, "https://fixture.invalid");
  if (url.pathname === "/me") return githubResponse(mode);
  if (mode === "failed") return serverError();
  if (url.pathname === "/me/repositories" && request.method === "POST") {
    const value = (request.body as { url: string }).url;
    const match = /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+)\/?$/.exec(value);
    if (!match) return json({ code: "REPOSITORY_URL_INVALID", message: "합성 주소 거부" }, 400);
    const code = query("registration");
    if (code) return json({ code, message: "합성 등록 거부" }, code === "REPOSITORY_UNVERIFIED" ? 422 : 403);
    const repositoryId = "registered-" + match[1] + "-" + match[2];
    let row = repositories.find(item => item.repositoryId === repositoryId);
    // 같은 주소를 다시 등록하면 같은 저장소를 돌려준다(목록에 겹쳐 더하지 않는다).
    if (!row) { row = { repositoryId, ownerLogin: match[1], name: match[2], url: value, allowedScopeRevision: "v1" }; repositories.push(row); }
    return json({ ...row, registrationId: "registration-" + repositoryId }, 201);
  }
  if (url.pathname === "/me/repositories") {
    if (mode === "disconnected" || mode === "reauth") return connectionRequired();
    if (mode === "list-403" || mode === "list-403-me-failed") { listRejected = true; return connectionRequired(); }
    const items = mode === "empty" ? [] : mode === "many" ? [...repositories, ...bulkRepositories] : repositories;
    return json({ items, page: { nextCursor: null } });
  }
  if (url.pathname === "/analysis-requests") return json({ items: mode === "empty" || mode === "no-history" ? [] : analyses, page: { nextCursor: null } });
  return json({ code: "RESOURCE_UNAVAILABLE", message: "없음" }, 404);
});

// #154 첫 분석 요청의 합성 응답. 주소의 intake 값으로 접수 결과를 바꾼다. 실제 접수·분석이 아니다.
const intake = () => query("intake") ?? "accepted";
const NOTICE = { noticeRevision: "preview-notice-v1", text: "[미리보기 합성 안내]\n이 저장소의 커밋·PR·이슈를 분석합니다.\n\n이 화면의 동의는 실제 자료 처리 동의가 아닙니다." };
const rejectWith = (code: string, status: number) => json({ code, message: "모의 거부" }, status);
/** 받은 키별 결과. 응답 불명 시나리오에서 같은 키로 다시 보내면 앞서 받아 둔 요청을 200으로 돌려준다. */
const acceptedKeys = new Map<string, string>();
/** 최초 전송만 429로 거부한다. 같은 키로 다시 보내면 아래의 202 접수로 이어진다. */
const limitedKeys = new Set<string>();
let consentRejected = false;

const requestApi = createAnalysisRequestApi(async (path, request) => {
  await delay(400);
  const mode = intake();
  if (path === "/analysis-notice") {
    if (mode === "notice-failed") return serverError();
    if (mode === "notice-unavailable") return rejectWith("INTERNAL_ERROR", 403);
    return json(consentRejected ? { ...NOTICE, noticeRevision: "preview-notice-v2" } : NOTICE);
  }
  if (path !== "/analysis-requests" || request.method !== "POST") return json({ code: "RESOURCE_UNAVAILABLE", message: "없음" }, 404);
  const body = request.body as { repositoryId: string; retryOfRequestId?: string };
  const key = request.idempotencyKey ?? "";
  if (acceptedKeys.has(key)) return json(status(body.repositoryId, "QUEUED", "NOT_READY", { requestId: acceptedKeys.get(key) }), 200);
  switch (mode) {
    case "existing": return json(status(body.repositoryId, "RUNNING", "NOT_READY"), 200);
    case "daily-limit": return rejectWith("DAILY_LIMIT_REACHED", 429);
    case "limited":
      if (!limitedKeys.has(key)) {
        limitedKeys.add(key);
        // 공통 호출이 Retry-After: 3에서 읽은 남은 초를 합성한다. 실제 접수 API를 부르지 않는다.
        return { ...await rejectWith("RATE_LIMITED", 429), retryAfterSeconds: 3 };
      }
      break;
    case "in-progress": return json({ code: "ANALYSIS_IN_PROGRESS", message: "모의 거부", details: { existingRequestId: "req-queue-repo" } }, 409);
    case "consent":
      if (!consentRejected) { consentRejected = true; return rejectWith("CONSENT_REQUIRED", 403); }
      break;
    case "github": return rejectWith("GITHUB_CONNECTION_REQUIRED", 403);
    case "not-allowed": return rejectWith("REPOSITORY_NOT_ALLOWED", 403);
    case "private": return rejectWith("REPOSITORY_PRIVATE", 403);
    case "unsupported": return rejectWith("REPOSITORY_UNSUPPORTED", 403);
    case "unverified": return rejectWith("REPOSITORY_UNVERIFIED", 422);
    case "unavailable": return rejectWith("INTERNAL_ERROR", 403);
    case "deferred": return rejectWith("REANALYSIS_DEFERRED", 409);
    // 실패 재요청(retryOfRequestId 있음)만 거부한다. 첫 요청은 아래 202로 이어진다.
    case "retry-not-allowed": if (body.retryOfRequestId) return rejectWith("RETRY_NOT_ALLOWED", 409); break;
    case "retry-missing": if (body.retryOfRequestId) return json({ code: "RESOURCE_UNAVAILABLE", message: "모의 거부" }, 404); break;
    case "unknown":
      // 서버는 받아 두었는데 응답만 잃은 경우를 흉내 낸다. 같은 키의 다음 전송은 위에서 200이 된다.
      acceptedKeys.set(key, `req-new-${body.repositoryId}`);
      return serverError();
  }
  acceptedKeys.set(key, `req-new-${body.repositoryId}`);
  const created = status(body.repositoryId, "QUEUED", "NOT_READY", { requestId: `req-new-${body.repositoryId}` });
  // 접수 뒤 「등록된 저장소」를 다시 읽으면 이 저장소의 최신 요청이 새 대기 요청으로 보이게 합성 이력에 더한다.
  analyses.push(created);
  return json(created, 202);
});

const catchApi = createCatchApi(async (path) => {
  await delay(120);
  const url = new URL(path, "https://fixture.invalid");
  if (url.pathname === "/catches") {
    const repositoryId = url.searchParams.get("repositoryId");
    return json({ items: previewCatches.filter((item) => !repositoryId || item.repositoryId === repositoryId), page: { nextCursor: null } });
  }
  const item = previewCatches.find((entry) => entry.catchId === decodeURIComponent(url.pathname.split("/").at(-1) ?? ""));
  return item ? json(item) : json({ code: "RESOURCE_UNAVAILABLE", message: "없음" }, 404);
});

export function RepositoryManagementPreview() {
  // 제품 페이지처럼 내 Catch 저장소 선택의 이름을 같은 합성 목록에서 읽고, 모달 닫기·Catch 보기·URL 등록 성공 때 다시 읽는다.
  const options = useMemo(() => createRepositoryOptionsStore(repositoryApi), []);
  const names = useSyncExternalStore(options.subscribe, options.getSnapshot, options.getSnapshot);
  useEffect(() => {
    void options.refresh();
    return () => options.dispose();
  }, [options]);
  return (
    <>
      <aside className={styles.previewToolbar}>
        <strong>저장소 관리 · 모의 응답</strong>
        <p>자료와 응답은 모두 예시입니다. 실제 로그인·API·분석 결과가 아닙니다.</p>
        <p>
          주소에 scenario=many(쪽 번호 많음) · no-history(모두 분석 전) · empty(등록 0건) · failed · me-failed · disconnected · reauth
          · list-403(목록 403 뒤 재확인하면 재인증 필요) · list-403-me-failed(재확인 실패)를 붙여 상태를 바꿉니다. delay=3000처럼 응답을 늦출 수 있습니다.
        </p>
        <p>
          분석 요청(#154)은 intake=accepted(기본) · existing · in-progress · consent · unknown · limited · daily-limit · github · not-allowed · private
          · unsupported · unverified · unavailable · deferred · notice-failed · notice-unavailable · retry-not-allowed · retry-missing으로 바꿉니다.
          limited는 3초 제한 뒤 같은 요청을 다시 보내면 접수됩니다. 등록 거부는 registration=REPOSITORY_PRIVATE처럼 붙입니다.
        </p>
      </aside>
      <AssetsConnected api={catchApi} repositories={names.repositories}
        repositoryManagement={(bindings) => (
          <RepositoryManagement api={repositoryApi} requestApi={requestApi} bindings={withRepositoryNameRefresh(bindings, () => { void options.refresh(); })} />
        )} />
    </>
  );
}
