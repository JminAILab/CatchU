import type { RequestSnapshot, RetryTarget } from "../analysis-request/analysis-request-store.ts";
import type { AnalysisSummary } from "./repository-api.ts";
import { pageOf, type RegisteredRow } from "./repository-status.ts";

/**
 * 저장소 관리의 동의 모달(#665): 무엇을 대상으로 열고, 무엇을 보이고, 닫은 뒤 초점을 어디에 둘지. 화면과 분리한 순수 함수다.
 * 모달에는 저장소 선택 단계가 없다. 행에서 열면 그 행의 저장소가 대상이고, 확인하지 못한 요청이 남아 있으면 그 요청이 먼저다.
 * 접수 허용과 결과 처리는 #154 분석 요청 상태 객체의 규칙을 그대로 쓴다.
 */

/** 모달을 연 버튼. 행의 [분석 요청]·[다시 분석] 또는 카드 머리의 [보낸 분석 요청 확인]. */
export type DialogOpener = { place: "row"; repositoryId: string; action: "request" | "retry" } | { place: "header" };

/**
 * 열린 모달.
 * - `request`·`retry`: 새 요청을 입력한다. 분석 가능 목록과 고지를 읽은 뒤 그 행의 저장소가 목록에 있으면 대상으로 정한다.
 * - `confirm`: 확인하지 못한 요청(요청 중·응답 불명·빈도 제한)의 확인 흐름. 목록·고지를 새로 읽지 않고 대상·고지·키·본문·대기 기한을
 *   바꾸지 않는다. `retry`는 그 요청이 실패 재요청인지이며, 결과가 나온 뒤에도 대상이 남으면 같은 종류의 입력을 보인다.
 */
export type DialogTarget = { opener: DialogOpener; kind: "request" | "retry" | "confirm"; repositoryId: string; retry: boolean };

/** 버튼을 눌렀을 때 열 모달. 확인할 요청이 없는데 카드 머리 버튼을 눌렀으면(그사이 결과가 확인됨) 열지 않는다. */
export function dialogTarget(
  opener: DialogOpener, request: Pick<RequestSnapshot, "phase" | "pendingRepositoryId" | "pendingRetry">,
): DialogTarget | null {
  if (request.phase !== "editing") {
    const repositoryId = request.pendingRepositoryId ?? (opener.place === "row" ? opener.repositoryId : null);
    return repositoryId === null ? null : { opener, kind: "confirm", repositoryId, retry: request.pendingRetry };
  }
  if (opener.place === "header") return null;
  return { opener, kind: opener.action, repositoryId: opener.repositoryId, retry: opener.action === "retry" };
}

/**
 * 새 요청 입력에서 그 행의 저장소를 지금 대상으로 정할지. 분석 가능 목록과 고지를 다 읽었고(고지는 실패여도 읽기는 끝난 것),
 * 그 행의 저장소가 목록에 있으며, 아직 대상이 아니고 접수·거부 안내도 없을 때다. 거부로 대상이 풀린 뒤에는 다시 정하지 않는다.
 */
export function shouldSelectTarget(target: DialogTarget | null, request: RequestSnapshot): boolean {
  if (!target || target.kind === "confirm") return false;
  if (request.phase !== "editing" || request.message !== null || request.selectedId === target.repositoryId) return false;
  if (request.notice.state === "loading" || request.repositories.state !== "ready") return false;
  return request.repositories.value.some((item) => item.repositoryId === target.repositoryId);
}

/**
 * 모달에 보일 것.
 * - `pending`: 붙잡은 요청의 확인 흐름(지금처럼 고지·동의 문장·[같은 요청 다시 보내기]).
 * - `connection`: 입력 단계의 재연동 안내.
 * - `lookup`: 분석 가능 목록을 읽는 중이거나 읽지 못함(지금 실패 안내).
 * - `unlisted`: 그 행의 저장소가 분석 가능 목록에 없어 요청할 수 없다는 이유만.
 * - `closed`: 대상이 풀렸거나(접수·접수 거부·하루 제한) 더 요청할 수 없다(이력이 생김·서버가 재요청을 허용하지 않음). 안내와 [닫기]만 보인다.
 * - `form`: 고지·동의 문장·요청 버튼. 고지가 바뀌어 다시 동의해야 하는 거부처럼 대상이 남은 결과도 여기다.
 */
export type DialogView =
  | { kind: "pending" }
  | { kind: "connection" }
  | { kind: "lookup"; repositories: Exclude<RequestSnapshot["repositories"], { state: "ready" }> }
  | { kind: "unlisted" }
  | { kind: "closed" }
  | { kind: "form"; mode: "request" | "retry"; retryTarget: RetryTarget | null };

/**
 * 모달 내용. `latest`는 대상 저장소의 지금 최신 요청(등록된 저장소 목록 기준, 없으면 null)이고, `blocked`는 연동 상태 때문에
 * 새 요청을 받지 않을 때다. 대상이 남았는지는 상태 객체의 선택(`selectedId`)으로 본다. 접수 거부 4종(`REPOSITORY_NOT_ALLOWED`·비공개·
 * 지원 불가·확인 불가)·하루 제한·접수는 상태 객체가 선택을 풀고, 다시 동의해야 하는 거부(`CONSENT_REQUIRED` 등)는 선택을 남긴다.
 */
export function dialogView(target: DialogTarget, request: RequestSnapshot, latest: AnalysisSummary | null, blocked: boolean): DialogView {
  if (request.phase !== "editing") return { kind: "pending" };
  if (blocked) return { kind: "connection" };
  const held = request.selectedId === target.repositoryId;
  if (!held && (target.kind === "confirm" || request.message !== null)) return { kind: "closed" };
  if (request.repositories.state !== "ready") return { kind: "lookup", repositories: request.repositories };
  if (!request.repositories.value.some((item) => item.repositoryId === target.repositoryId)) return { kind: "unlisted" };
  const mode = target.kind === "confirm" ? (target.retry ? "retry" : "request") : target.kind;
  // 모달은 행이 지금 두는 입구만 이어 간다. 첫 요청은 이력이 없는 동안만, 재분석은 서버가 지금도 허용한 최신 요청에만 보낸다.
  // 그사이 다시 읽은 목록에서 이력이 생겼거나 허용이 바뀌었으면 더 요청할 수 없다.
  if (mode === "request") return latest === null ? { kind: "form", mode, retryTarget: null } : { kind: "closed" };
  if (!latest?.retryAllowed) return { kind: "closed" };
  return { kind: "form", mode, retryTarget: { requestId: latest.requestId, repositoryId: latest.repositoryId, retryAllowed: true } };
}

/** 동의 모달을 닫은 뒤 초점을 둘 곳. `row`는 그 행이 있는 쪽(`page`)으로 옮긴 뒤 그 행의 버튼에 둔다. */
export type FocusTarget =
  | { kind: "row"; repositoryId: string; control: "request" | "retry" | "expand"; page: number }
  | { kind: "list-title" }
  | { kind: "header-entry" }
  | { kind: "active-tab" };

/**
 * 모달을 닫으면 연 버튼으로 초점을 돌려준다. 그 버튼이 없어졌으면 같은 행의 펼침 버튼으로, 행도 보이지 않으면(검색어로 걸러졌거나
 * 목록에서 빠졌거나 목록을 읽지 못함) 목록 제목으로 돌려준다. 쪽은 다시 읽은 목록에서 그 행이 있는 쪽이다.
 * 카드 머리의 [보낸 분석 요청 확인]으로 열었으면 그 버튼이 남아 있을 때 그 버튼, 없어졌으면 지금 열린 탭이다.
 * `rows`는 지금 검색어로 거른 행이고 목록을 읽지 못했으면 null이다. `headerEntry`는 닫은 뒤에도 카드 머리 버튼이 보이는지다.
 */
export function focusAfterClose(opener: DialogOpener, rows: readonly RegisteredRow[] | null, headerEntry: boolean): FocusTarget {
  if (opener.place === "header") return headerEntry ? { kind: "header-entry" } : { kind: "active-tab" };
  const row = rows?.find((item) => item.repositoryId === opener.repositoryId);
  const page = rows && row ? pageOf(rows, row.repositoryId) : null;
  if (!row || page === null) return { kind: "list-title" };
  // 행의 버튼은 지금 판정 그대로다: 이력이 없으면 [분석 요청], 서버가 재요청을 허용하면 [다시 분석], 이력이 있으면 펼침 버튼.
  const stays = opener.action === "request" ? row.latest === null : row.latest?.retryAllowed === true;
  if (stays) return { kind: "row", repositoryId: row.repositoryId, control: opener.action, page };
  if (row.latest !== null) return { kind: "row", repositoryId: row.repositoryId, control: "expand", page };
  return { kind: "list-title" };
}
