import type { AnalysisFailure, AnalysisSummary, Application, EligibleRepository, GitHubState, Lookup } from "./repository-api.ts";
import type { RequestSnapshot } from "../analysis-request/analysis-request-store.ts";

/**
 * 저장소 관리의 상태 표시 규칙(#153·#665). web 기능 설계 「내 자산 화면 구조」·「화면 상태 전이」와
 * #153 입출력 제안의 아이콘 표를 따른다. 닫힌 반영 실패의 실패 표시·종료 사유는 #288. 재요청 가능 여부는 화면이 판단하지 않고 서버의 retry.allowed만 따른다.
 */

export type StatusIcon = "analyzing" | "success" | "partial" | "failed";

export const STATUS_LABEL: Record<StatusIcon, string> = {
  analyzing: "분석 중",
  success: "성공",
  partial: "부분 실패",
  failed: "실패",
};

export type ConnectedRepository = {
  repositoryId: string;
  /** 선정 목록에서 찾은 표시 이름. 못 찾으면 null(식별자로 대신 표시). */
  displayName: string | null;
  latest: AnalysisSummary;
};

const time = (value: string) => Date.parse(value);

/**
 * 저장소별 최신 요청 하나를 고른다. submittedAt이 가장 늦은 요청, 같으면 updatedAt이 늦은 요청, 둘 다 같으면 먼저 받은 요청을 유지한다.
 * 기준은 E 담당 확인(#187 리뷰, 2026-10-06).
 */
export function latestByRepository(analyses: readonly AnalysisSummary[]): Map<string, AnalysisSummary> {
  const latest = new Map<string, AnalysisSummary>();
  for (const item of analyses) {
    const current = latest.get(item.repositoryId);
    if (!current) { latest.set(item.repositoryId, item); continue; }
    const bySubmit = time(item.submittedAt) - time(current.submittedAt);
    if (bySubmit > 0 || (bySubmit === 0 && time(item.updatedAt) > time(current.updatedAt))) latest.set(item.repositoryId, item);
  }
  return latest;
}

export function repositoryDisplayName(repository: EligibleRepository): string {
  return repository.ownerLogin ? `${repository.ownerLogin}/${repository.name}` : repository.name;
}

/** 분석 접수 이력이 있는 저장소. 최근 요청 순으로 정렬한다. 이름은 선정 목록과 식별자로 합친다. */
export function connectedRepositories(
  repositories: readonly EligibleRepository[],
  analyses: readonly AnalysisSummary[],
): ConnectedRepository[] {
  const names = new Map(repositories.map((repository) => [repository.repositoryId, repositoryDisplayName(repository)]));
  return [...latestByRepository(analyses).values()]
    .sort((a, b) => time(b.submittedAt) - time(a.submittedAt))
    .map((latest) => ({ repositoryId: latest.repositoryId, displayName: names.get(latest.repositoryId) ?? null, latest }));
}

/** 「등록된 저장소」의 한 행(#665). 이력이 없으면 `latest`가 null이며 「분석 전」으로 보인다. */
export type RegisteredRow = { repositoryId: string; displayName: string | null; latest: AnalysisSummary | null };

/** 이력이 없는 등록 저장소의 짧은 상태. */
export const NOT_ANALYZED_LABEL = "분석 전";

/**
 * 「등록된 저장소」의 행(#665). 이력이 있는 행을 최근 요청 순으로 먼저 두고(등록 목록에 없으면 식별자로), 그 뒤에 이력이 없는
 * 등록 저장소를 등록 목록 응답 순(저장소 ID 순)으로 둔다. 같은 저장소 ID는 한 행만 둔다.
 */
export function registeredRows(
  repositories: readonly EligibleRepository[],
  analyses: readonly AnalysisSummary[],
): RegisteredRow[] {
  const rows: RegisteredRow[] = connectedRepositories(repositories, analyses);
  const seen = new Set(rows.map((row) => row.repositoryId));
  for (const repository of repositories) {
    if (seen.has(repository.repositoryId)) continue;
    seen.add(repository.repositoryId);
    rows.push({ repositoryId: repository.repositoryId, displayName: repositoryDisplayName(repository), latest: null });
  }
  return rows;
}

/** 행에 보이는 이름. 등록 목록에서 이름을 찾지 못한 이력 저장소는 식별자로 보인다. */
export const rowName = (row: Pick<RegisteredRow, "repositoryId" | "displayName">): string => row.displayName ?? `저장소 ${row.repositoryId}`;

/** 검색어로 받은 목록 안에서 거른다(#665). 앞뒤 공백은 빼고 대소문자를 가리지 않으며, 보이는 이름(소유자/이름)에 검색어가 들어 있는 행만 남긴다. */
export function searchRows<T extends Pick<RegisteredRow, "repositoryId" | "displayName">>(rows: readonly T[], query: string): readonly T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return rows;
  return rows.filter((row) => rowName(row).toLowerCase().includes(needle));
}

/** 한 쪽에 보이는 행 수(#665). 쪽당 개수는 고르지 않는다. */
export const PAGE_SIZE = 10;

/** 쪽 수. 행이 없어도 1쪽이다. */
export const pageCount = (total: number): number => Math.max(1, Math.ceil(total / PAGE_SIZE));

/** 보일 쪽(1부터). 쪽 수를 넘으면 마지막 쪽, 1보다 작으면 1쪽이다. 목록이 줄어도 빈 쪽을 보이지 않는다. */
export const shownPage = (page: number, total: number): number => Math.min(Math.max(1, Math.trunc(page) || 1), pageCount(total));

/** 그 쪽의 행. 마지막 쪽이나 검색 결과가 적으면 그 개수만이다. */
export function pageRows<T>(rows: readonly T[], page: number): readonly T[] {
  const start = (shownPage(page, rows.length) - 1) * PAGE_SIZE;
  return rows.slice(start, start + PAGE_SIZE);
}

/** 그 행이 있는 쪽. 행이 없으면 null이다. */
export function pageOf(rows: readonly Pick<RegisteredRow, "repositoryId">[], repositoryId: string): number | null {
  const index = rows.findIndex((row) => row.repositoryId === repositoryId);
  return index < 0 ? null : Math.floor(index / PAGE_SIZE) + 1;
}

/**
 * 쪽 번호 줄(null은 「…」). 7쪽 이하면 모두 보이고, 넘으면 첫 쪽·마지막 쪽·지금 쪽과 그 양옆을 보이되 늘 7칸이 되게 맞춘다.
 * 사이에 한 쪽만 빠지면 「…」 대신 그 번호를 보인다.
 */
export function pageItems(current: number, count: number): (number | null)[] {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const keep = new Set([1, count, current - 1, current, current + 1]);
  if (current <= 4) for (let page = 2; page <= 5; page += 1) keep.add(page);
  if (current >= count - 3) for (let page = count - 4; page < count; page += 1) keep.add(page);
  const pages = [...keep].filter((page) => page >= 1 && page <= count).sort((a, b) => a - b);
  const items: (number | null)[] = [];
  let last = 0;
  for (const page of pages) {
    if (page - last === 2) items.push(last + 1);
    else if (page - last > 2) items.push(null);
    items.push(page);
    last = page;
  }
  return items;
}

/**
 * 요청이 닫혔는데(CLOSED) 반영 완료(APPLIED)가 아니다 = 반영 실패로 닫힌 요청(#288). 서버가 더 반영하지 않으므로 분석 중에 두지 않는다.
 * 처리 결과(processing)는 바꾸지 않고, 처리 실패(FAILED)와 다른 반영 실패 문구로 구분한다.
 */
export function isClosedUnapplied(status: Pick<AnalysisSummary, "lifecycle" | "application">): boolean {
  return status.lifecycle === "CLOSED" && status.application !== "APPLIED";
}

export function statusIcon(status: Pick<AnalysisSummary, "lifecycle" | "processing" | "application">): StatusIcon {
  const { processing, application } = status;
  if (processing === "FAILED") return "failed";
  if (isClosedUnapplied(status)) return "failed";
  if (processing === "QUEUED" || processing === "RUNNING" || processing === "UNCERTAIN") return "analyzing";
  // 닫히기 전(ACTIVE)에는 처리가 끝나도 서비스 반영(APPLIED) 전까지 결과를 볼 수 없으므로 분석 중으로 묶는다(반영 실패·복구 포함).
  if (application !== "APPLIED") return "analyzing";
  return processing === "PARTIAL_FAILED" ? "partial" : "success";
}

/**
 * 반영 대기 중 처리 시한을 넘겨 닫혔다는 서버 기록(계약: failures의 stage APPLICATION, code PROCESSING_DEADLINE_EXCEEDED).
 * 다른 단계의 실패(수집·생성·전달 단계의 시한 초과 포함)나 업무 거부 같은 다른 반영 실패 code는 종료 사유로 쓰지 않는다.
 */
const isApplicationDeadline = (failure: AnalysisFailure) =>
  failure.stage === "APPLICATION" && failure.code === "PROCESSING_DEADLINE_EXCEEDED";

const CLOSED_UNAPPLIED_TEXT = "결과를 서비스에 반영하지 못하고 요청이 종료되었습니다. 분석 실패와는 다른 상태입니다.";
const APPLICATION_DEADLINE_TEXT = "종료 사유: 정해진 처리 시간 안에 결과를 반영하지 못했습니다.";

/** [Catch 보기]는 서버가 본인 열람 준비를 알리고 등록된 Catch가 있을 때만 보인다(W3). */
export function canShowCatches(status: Pick<AnalysisSummary, "ownerResultsReady" | "registeredCatchIds">): boolean {
  return status.ownerResultsReady && status.registeredCatchIds.length > 0;
}

const APPLICATION_TEXT: Partial<Record<Application, string>> = {
  NOT_READY: "분석이 끝나 결과를 반영할 준비를 하고 있습니다.",
  PENDING: "분석이 끝나 결과 반영을 기다리고 있습니다.",
  APPLYING: "분석 결과를 서비스에 반영하고 있습니다.",
  APPLY_FAILED: "분석은 끝났지만 결과를 서비스에 반영하지 못했습니다. 분석 실패와는 다른 상태입니다.",
  RECOVERING: "분석 결과 반영을 복구하고 있습니다.",
};

const FAILED_APPLICATION_TEXT: Partial<Record<Application, string>> = {
  PENDING: "실패 결과의 반영을 기다리고 있습니다.",
  APPLYING: "실패 결과를 반영하고 있습니다.",
  APPLY_FAILED: "실패 결과를 서비스에 반영하지 못했습니다.",
  RECOVERING: "실패 결과 반영을 복구하고 있습니다.",
};

/**
 * 행을 펼쳤을 때의 설명 문장. 실행 불명·반영 실패·복구를 분석 실패나 재요청 가능 상태로 쓰지 않는다.
 * 재요청 안내는 서버의 retry.allowed만 따른다(상태 필드나 retry.reason으로 다시 계산하지 않는다).
 */
export function statusDetails(status: AnalysisSummary): string[] {
  const lines: string[] = [];
  const catchCount = status.ownerResultsReady ? status.registeredCatchIds.length : 0;
  const closedUnapplied = isClosedUnapplied(status);
  // 종료 사유는 닫힌 반영 실패에서만 보인다. 닫히기 전에는 시한 판정이 없으므로 이 항목도 없다.
  const deadline = closedUnapplied && status.failures.some(isApplicationDeadline);
  // 닫힌 반영 실패: 처리 결과(성공·0건·부분 실패 등)와 관계없이 같은 반영 실패 안내와 종료 사유를 보인다.
  // 처리 실패(FAILED)는 아래의 처리 실패 문구를 그대로 쓰고 종료 사유만 덧붙인다.
  const processingText = closedUnapplied && status.processing !== "FAILED" ? "CLOSED_UNAPPLIED" : status.processing;
  switch (processingText) {
    case "CLOSED_UNAPPLIED":
      lines.push(CLOSED_UNAPPLIED_TEXT);
      if (deadline) lines.push(APPLICATION_DEADLINE_TEXT);
      break;
    case "QUEUED":
      lines.push("분석 요청이 접수되어 순서를 기다리고 있습니다.");
      break;
    case "RUNNING":
      lines.push("저장소를 분석하고 있습니다.");
      break;
    case "UNCERTAIN":
      lines.push("분석 실행이 아직 확인되지 않았습니다. 실패로 정해진 것은 아니며, 잠시 후 상태를 다시 확인해 주세요.");
      break;
    case "FAILED": {
      lines.push("분석에 실패했습니다.");
      const applied = FAILED_APPLICATION_TEXT[status.application];
      if (applied) lines.push(applied);
      if (deadline) lines.push(APPLICATION_DEADLINE_TEXT);
      break;
    }
    default: {
      if (status.application !== "APPLIED") {
        lines.push(APPLICATION_TEXT[status.application] ?? "분석 결과를 확인하고 있습니다.");
        break;
      }
      if (status.processing === "PARTIAL_FAILED") {
        lines.push(catchCount > 0
          ? `일부 결과만 제공되었습니다. 준비된 Catch ${catchCount}개를 볼 수 있습니다.`
          : "일부 결과만 제공되었고, 볼 수 있는 Catch는 없습니다.");
      } else {
        lines.push(catchCount > 0 ? `분석을 마쳤습니다. Catch ${catchCount}개가 준비되었습니다.` : "분석을 마쳤습니다. 검토할 Catch가 없습니다.");
      }
    }
  }
  if (status.processing === "FAILED" || status.processing === "PARTIAL_FAILED") {
    // 종료 사유로 따로 보인 반영 시한 항목은 처리 단계의 실패 목록에 다시 넣지 않는다.
    const parts = deadline ? status.failures.filter((failure) => !isApplicationDeadline(failure)) : status.failures;
    lines.push(...parts.map((failure) => `실패한 부분: ${failure.message}`));
  }
  if (status.retryAllowed) lines.push("새로 동의하고 다시 요청할 수 있습니다.");
  if (["SUCCEEDED", "EMPTY", "PARTIAL_FAILED", "FAILED"].includes(status.processing)) {
    if (status.ownCommitObservation === "NONE") lines.push("확인한 범위에서 본인 기록이 없습니다. GitHub 계정에 연결되지 않은 메일로 쓴 커밋은 본인 기록으로 세지 않습니다.");
    else if (status.ownCommitObservation === "UNKNOWN") lines.push("본인 커밋 유무를 끝까지 확인하지 못했습니다. 본인 기록이 없다는 뜻은 아닙니다.");
    else if (status.ownCommitObservation === "FOUND") lines.push("연결한 GitHub 계정의 본인 커밋을 확인했습니다.");
    lines.push(...(status.collectionLimitNotes ?? []).map(note => `수집 한계: ${note}`));
  }
  return lines;
}

/**
 * 선정 목록의 연결 필요(403) 뒤 `/me` 재조회 결과를 화면 상태로 바꾼다(#153).
 * - 연결 해제·재인증 필요: 영역의 연동 상태를 그 값으로 바꾸고, 「등록된 저장소」에는 연동 안내를 보인다.
 * - 다시 연결됨: 연동 상태는 그대로, 목록은 일반 조회 실패로 남겨 사용자가 다시 시도한다.
 * - 재조회 실패: 연동 해제나 재인증 필요로 추정하지 않는다. 연동 상태도 목록도 조회 실패다.
 */
export type ConnectionCheckView = {
  github: { state: "ready"; value: GitHubState } | { state: "failed" };
  connected: { state: "failed"; github?: Exclude<GitHubState, "CONNECTED"> };
};
export function connectionCheckView(github: Lookup<GitHubState>): ConnectionCheckView {
  if (github.kind !== "success") return { github: { state: "failed" }, connected: { state: "failed" } };
  const value = github.data;
  return { github: { state: "ready", value }, connected: value === "CONNECTED" ? { state: "failed" } : { state: "failed", github: value } };
}

/** 영역의 연동 상태 표시. 화면의 연동 상태 조회 결과와 같은 모양이다. */
export type GitHubLoad = { state: "loading" } | { state: "failed" } | { state: "ready"; value: GitHubState };

/**
 * 카드 머리에 [보낸 분석 요청 확인]을 보일지(#153·#665). 확인하지 못한 분석 요청(#154의 요청 중·응답 불명·빈도 제한)이 남아 있으면
 * 연동 상태와 관계없이 참이다. 같은 화면에 남은 키·본문·대기 기한으로 그 요청의 결과를 확인하게 하려는 것이며 새 요청을 시작하는
 * 수단이 아니라서, 입력 중이면 숨고 결과가 확인되면 사라진다.
 */
export function showsPendingRequestEntry(phase: RequestSnapshot["phase"]): boolean {
  return phase !== "editing";
}

/**
 * 분석 요청 영역에 보일 연결 안내(#153). 입력 단계에서 이 값이 있으면 새 요청 조작 대신 재연동 안내를 보인다.
 * - 영역에서 연결 해제·재인증 필요가 확인됐으면 그 값.
 * - 서버가 접수를 연결 필요(403 `GITHUB_CONNECTION_REQUIRED`)로 거부한 뒤 「등록된 저장소」를 다시 불러오는 중이면 `CHECKING`.
 * - 연동 상태 로딩·조회 실패는 미연결로 추정하지 않는다(없음).
 */
export function requestConnectionNotice(
  github: GitHubLoad, rejectedForConnection: boolean, connectedState: "loading" | "checking" | "ready" | "failed",
): "DISCONNECTED" | "REAUTH_REQUIRED" | "CHECKING" | undefined {
  if (github.state === "ready" && github.value !== "CONNECTED") return github.value;
  if (rejectedForConnection && (connectedState === "loading" || connectedState === "checking")) return "CHECKING";
  return undefined;
}
