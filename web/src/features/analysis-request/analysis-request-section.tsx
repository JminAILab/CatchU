"use client";

import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { routes } from "@/lib/routes";
import type { DialogView } from "../repository-management/repository-dialog";
import type { AnalysisRequestStore, RequestSnapshot } from "./analysis-request-store";
import styles from "./analysis-request.module.css";

/**
 * 연결 상태 때문에 새 요청을 받지 않을 때 보일 안내(#153 조립이 정한다).
 * 연결 해제·재인증 필요가 확인됐거나, 연결 필요 거부 뒤 연동 상태를 다시 확인하는 중이다.
 */
export type ConnectionNotice = "DISCONNECTED" | "REAUTH_REQUIRED" | "CHECKING";

/** 모달을 연 종류. 대상 저장소 줄의 앞말과 고지 제목을 고른다. */
export type DialogKind = "request" | "retry" | "confirm";

/**
 * 저장소 관리 동의 모달의 내용(#154·#665). 저장소 선택 단계 없이, 연 행의 저장소(또는 확인하지 못한 요청의 저장소)를 대상으로
 * 현재 고지를 버튼 앞에 보이고 버튼 하나로 동의와 요청을 보낸다. 무엇을 보일지는 `view`(repository-dialog.ts)가 정한다.
 * - 붙잡은 요청(요청 중·응답 불명·빈도 제한)은 지금처럼 고지·동의 문장·[같은 요청 다시 보내기]와 결과 안내를 보인다.
 * - 대상이 풀렸거나 더 요청할 수 없으면 안내만 보이고 요청 버튼을 두지 않는다. 고지가 바뀌어 다시 동의해야 하는 거부처럼 대상이 남으면
 *   고지·동의 문장·요청 버튼을 그대로 둔다.
 * 고지 본문과 서버 안내는 React 텍스트로만 그린다(HTML로 해석하지 않음). 줄바꿈은 CSS로 살린다.
 */
export function AnalysisRequestDialogBody({ store, view, kind, repositoryName, connectionNotice }: {
  store: AnalysisRequestStore;
  view: DialogView;
  kind: DialogKind;
  /** 대상 저장소의 보이는 이름. */
  repositoryName: string;
  connectionNotice?: ConnectionNotice;
}) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const baseId = useId();
  const { notice, phase, retryAt, pendingRetry, message } = snapshot;
  const [, setTick] = useState(0);
  const waitSeconds = retryAt === null ? 0 : store.retryWaitSeconds();
  const limitedWaiting = waitSeconds > 0;

  // 시간 경과는 화면에만 반영하고 자동 전송하지 않는다. 모달을 닫거나 기한이 지나면 타이머를 정리한다.
  useEffect(() => {
    if (!limitedWaiting) return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [limitedWaiting, retryAt]);

  const retry = view.kind === "form" ? view.mode === "retry" : view.kind === "pending" ? pendingRetry : kind === "retry";
  const noticeSection = (
    <section className={styles.notice} aria-labelledby={`${baseId}-notice`}>
      <h3 id={`${baseId}-notice`}>{retry ? "다시 요청할 때의 분석 안내" : "분석 안내"}</h3>
      <NoticeBody notice={notice} labelledBy={`${baseId}-notice`} onRetry={() => { void store.loadNotice(); }} />
    </section>
  );
  const consent = (
    <p className={styles.muted}>
      {retry
        ? "[동의하고 다시 요청]을 누르면 위 안내에 새로 동의하고 이 저장소의 분석을 다시 요청합니다. 이전 요청의 동의는 다시 쓰지 않습니다."
        : "[동의하고 분석 요청]을 누르면 위 안내에 동의하고 이 저장소의 분석을 요청합니다. 이 동의는 이번 요청에만 쓰입니다."}
    </p>
  );
  const target = view.kind === "pending" ? (
    <p className={styles.pending}>{pendingLabel(phase, pendingRetry)}<strong>{repositoryName}</strong></p>
  ) : (
    <p className={styles.target}>
      {view.kind === "form" ? (retry ? "다시 분석할 저장소: " : "분석할 저장소: ") : "저장소: "}<strong>{repositoryName}</strong>
    </p>
  );

  return (
    <div className={styles.section}>
      {target}
      {view.kind === "connection" && connectionNotice && (
        <ConnectionRequired notice={connectionNotice} linked={message?.action === "github"} />
      )}
      {view.kind === "lookup" && (
        <RepositoryLookup repositories={view.repositories} onRetry={() => { void store.loadRepositories(); }} />
      )}
      {view.kind === "unlisted" && (
        <p className={styles.muted}>이 저장소는 지금 분석할 수 있는 저장소 목록에 없어 분석을 요청할 수 없습니다.</p>
      )}
      {view.kind === "closed" && !message && (
        <p className={styles.muted}>이 저장소는 지금 {retry ? "다시 분석을" : "분석을"} 요청할 수 없습니다. 창을 닫은 뒤 「등록된 저장소」에서 최신 상태를 확인해 주세요.</p>
      )}
      {(view.kind === "form" || view.kind === "pending") && <>{noticeSection}{consent}</>}

      {message && (
        <div className={message.tone === "error" ? styles.messageError : message.tone === "success" ? styles.messageSuccess : styles.messageInfo}
          role={message.tone === "error" ? "alert" : "status"}>
          <p>{message.text}</p>
          {message.action === "github" && <Link href={routes.profileGithub} className={styles.inlineLink}>GitHub 연동 확인하기</Link>}
        </div>
      )}

      {limitedWaiting && (
        <p className={styles.muted} role="status">같은 요청을 다시 보내기까지 {waitSeconds}초 남았습니다.</p>
      )}

      {(view.kind === "form" || view.kind === "pending") && (
        <div className={styles.actions}>
          {view.kind === "form" && view.mode === "request" && (
            <button type="button" className={styles.primaryButton} disabled={!store.canSubmit()} onClick={() => { void store.submit(); }}>
              동의하고 분석 요청
            </button>
          )}
          {view.kind === "form" && view.mode === "retry" && view.retryTarget && (
            <button type="button" className={styles.primaryButton} disabled={!store.canRetry(view.retryTarget)}
              onClick={() => { if (view.retryTarget) void store.retry(view.retryTarget); }}>
              동의하고 다시 요청
            </button>
          )}
          {view.kind === "pending" && phase === "submitting" && (
            <button type="button" className={styles.primaryButton} disabled aria-busy="true">요청 중…</button>
          )}
          {view.kind === "pending" && (phase === "unknown" || phase === "limited") && (
            <button type="button" className={styles.primaryButton} disabled={!store.canResend()} onClick={() => { void store.resend(); }}>
              같은 요청 다시 보내기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** 붙잡은 요청의 표시 이름 앞 문구. 실패 재요청이면 그렇다고 밝힌다. */
function pendingLabel(phase: RequestSnapshot["phase"], retry: boolean): string {
  if (phase === "submitting") return retry ? "다시 요청 중인 저장소: " : "요청 중인 저장소: ";
  if (phase === "limited") return retry ? "다시 보낼 재요청: " : "다시 보낼 요청: ";
  return retry ? "결과를 확인할 재요청: " : "결과를 확인할 요청: ";
}

/** 연결 해제·재인증 필요·확인 중의 재연동 안내. 거부 안내에 이미 연동 링크가 있으면 링크를 겹쳐 보이지 않는다. */
function ConnectionRequired({ notice, linked }: { notice: ConnectionNotice; linked: boolean }) {
  if (notice === "CHECKING") return <p className={styles.muted} role="status">GitHub 연동 상태를 확인하고 있습니다.</p>;
  const reauth = notice === "REAUTH_REQUIRED";
  return (
    <div className={styles.lookupFailed}>
      <p>{reauth ? "GitHub 연동을 다시 확인해야 새 분석을 요청할 수 있습니다." : "GitHub가 연동되어 있지 않아 새 분석을 요청할 수 없습니다."} 연동한 뒤 저장소와 분석 안내를 다시 확인해 주세요.</p>
      {!linked && <Link href={routes.profileGithub} className={styles.inlineLink}>{reauth ? "GitHub 다시 연동하기" : "GitHub 연동하기"}</Link>}
    </div>
  );
}

function NoticeBody({ notice, labelledBy, onRetry }: {
  notice: RequestSnapshot["notice"];
  labelledBy: string;
  onRetry: () => void;
}) {
  if (notice.state === "loading") return <p className={styles.muted} role="status">분석 안내를 불러오고 있습니다.</p>;
  if (notice.state === "failed") {
    return (
      <div className={styles.lookupFailed} role="alert">
        <p>분석 안내를 불러오지 못했습니다. 안내를 확인해야 분석을 요청할 수 있습니다.</p>
        <button type="button" className={styles.secondaryButton} onClick={onRetry}>안내 다시 불러오기</button>
      </div>
    );
  }
  if (notice.state === "unavailable") {
    // 서버가 지금은 고지를 줄 수 없다고 판정했다. 다시 동의를 유도하지 않는다.
    return (
      <div className={styles.lookupFailed} role="alert">
        <p>지금은 분석을 요청할 수 없습니다.</p>
        <button type="button" className={styles.secondaryButton} onClick={onRetry}>다시 확인</button>
      </div>
    );
  }
  return (
    <>
      {/* 길 수 있어 스크롤 영역에 둔다. 키보드로도 스크롤할 수 있게 초점을 받는다. */}
      <div className={styles.noticeText} tabIndex={0} aria-labelledby={labelledBy}>{notice.value.text}</div>
      <p className={styles.revision}>안내 판본 {notice.value.noticeRevision}</p>
    </>
  );
}

/** 분석 가능 목록을 읽는 중이거나 읽지 못했을 때(지금 실패 안내). 저장소가 없다는 뜻으로 보이지 않는다. */
function RepositoryLookup({ repositories, onRetry }: {
  repositories: Exclude<RequestSnapshot["repositories"], { state: "ready" }>;
  onRetry: () => void;
}) {
  if (repositories.state === "loading") return <p className={styles.muted} role="status">분석할 수 있는 저장소를 불러오고 있습니다.</p>;
  if (repositories.state === "failed") {
    return (
      <div className={styles.lookupFailed} role="alert">
        <p>분석할 수 있는 저장소를 불러오지 못했습니다. 저장소가 없다는 뜻은 아닙니다.</p>
        <button type="button" className={styles.secondaryButton} onClick={onRetry}>다시 불러오기</button>
      </div>
    );
  }
  return (
    <div className={styles.lookupFailed} role="alert">
      {repositories.code === "GITHUB_CONNECTION_REQUIRED" ? (
        <>
          <p>GitHub 연동을 다시 확인해야 분석할 저장소를 고를 수 있습니다.</p>
          <Link href={routes.profileGithub} className={styles.inlineLink}>GitHub 연동 확인하기</Link>
        </>
      ) : (
        <>
          <p>지금은 분석할 저장소를 고를 수 없습니다.</p>
          <button type="button" className={styles.secondaryButton} onClick={onRetry}>다시 확인</button>
        </>
      )}
    </div>
  );
}
