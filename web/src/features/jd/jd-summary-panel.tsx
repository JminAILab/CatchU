"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { AiNoticeLine } from "../../components/ai-consent/ai-notice-line";
import { useAiConsent } from "../../components/ai-consent/use-ai-consent";
import { routes } from "../../lib/routes";
import { beginRecipientLogin, recipientLoginHref } from "../../lib/recipient-login-return";
import type { JdApi } from "./jd-api";
import { JdRunResult } from "./jd-result-view";
import { jdSessionDeps, useJdSession } from "./jd-session";
import { createJdSummaryModel, type JdSummaryModel, type JdSummaryState } from "./jd-summary-model";
import { jdDateText, type JdRecipientContext, type SourceLocation } from "./jd-types";
import styles from "./jd-summary.module.css";

export function JdPicker({ state, model }: { state: JdSummaryState; model: JdSummaryModel }) {
  return <section aria-label="요약에 사용할 JD">
    <label className={styles.field}>저장한 JD
      <select className={styles.select} data-testid="jd-picker" value={state.selectedJd ?? ""} disabled={state.accepting} onChange={(e) => model.selectJd(e.target.value)}>
        <option value="">JD를 선택해 주세요</option>{state.jds.map((jd) => <option key={jd.jdId} value={jd.jdId}>{jd.title}</option>)}
      </select>
    </label>
    {state.jdState === "loading" && <p className={styles.help} role="status">JD를 불러오고 있습니다.</p>}
    {state.jdState === "ready" && state.jds.length === 0 && <p className={styles.help}>저장한 JD가 없습니다. [JD 관리 ↗]에서 JD를 저장한 뒤, 이 화면에서 [JD 새로고침]을 누르세요.</p>}
    <div className={styles.actions}>
      <a className={styles.link} data-testid="jd-manage-link" href={routes.jds} target="_blank" rel="noopener noreferrer" aria-label="JD 관리 (새 탭에서 열림)">JD 관리 ↗</a>
      <button className={styles.secondary} data-testid="jd-picker-refresh" type="button" disabled={state.jdState === "loading"} onClick={() => void model.loadJds()}>JD 새로고침</button>
      {state.jdCursor && <button className={styles.secondary} data-testid="jd-picker-more" type="button" disabled={state.jdState === "loading"} onClick={() => void model.loadJds(true)}>다음 JD 보기</button>}
    </div>
  </section>;
}
export function JdRunList({ state, model }: { state: JdSummaryState; model: JdSummaryModel }) {
  return <section className={styles.runs} aria-label="내 요약 실행 기록">
    <div className={styles.head}>
      <h3 className={styles.subHeading}>내 요약 실행 기록</h3>
      <button className={styles.secondary} data-testid="jd-runs-refresh" type="button" disabled={state.runState === "loading"} onClick={() => void model.loadRuns()}>실행 목록 새로고침</button>
    </div>
    {state.runState === "loading" && <p className={styles.help} role="status">실행 목록을 불러오고 있습니다.</p>}
    {state.runState === "ready" && !state.runs.length && <p className={styles.help}>이 링크에서 실행한 요약이 없습니다.</p>}
    <ul className={styles.runList}>{state.runs.map((run) => <li key={run.runId}>
      <button className={styles.runButton} data-testid="jd-run-select" type="button" aria-pressed={state.selectedRun === run.runId} onClick={() => void model.selectRun(run.runId)}>{run.title} · <time dateTime={run.createdAt}>{jdDateText(run.createdAt)}</time></button>
      <small>{run.status === "PENDING" ? "처리 중" : run.status === "DONE" ? "처리 완료" : "처리 실패"} · 요구사항 {run.requirementCount} · 결과 없음 {run.emptyCount} · 실패 {run.failedCount}</small>
    </li>)}</ul>
    {state.runCursor && <button className={styles.secondary} data-testid="jd-runs-more" type="button" disabled={state.runState === "loading"} onClick={() => void model.loadRuns(true)}>다음 실행 보기</button>}
  </section>;
}

/** C-11 props와 U10 API를 소비한다. 실제 4번 자리는 JdRecipientPanel이 공용 회원 호출을 주입한다. */
export function JdSummaryPanel({ client, showEvidence, ...context }: JdRecipientContext & {
  client: JdApi; showEvidence: (location: SourceLocation) => void;
}) {
  const session = useJdSession();
  const { token, isLoggedIn, getGrant, onAccessLost } = context;
  const model = useMemo(() => {
    void session.identity;
    void session.loggedIn;
    return createJdSummaryModel(client, { token, isLoggedIn, getGrant, onAccessLost }, jdSessionDeps);
  }, [client, token, isLoggedIn, getGrant, onAccessLost, session.identity, session.loggedIn]);
  const state = useSyncExternalStore(model.store.subscribe, model.store.get, model.store.get);
  useEffect(() => {
    model.activate();
    if (isLoggedIn && session.loggedIn) { void model.loadJds(); void model.loadRuns(); }
    else model.clear();
    return () => model.dispose();
  }, [model, isLoggedIn, session.loggedIn]);
  if (session.checking) return <section className={styles.card}><h2 className={styles.heading}>JD 요약</h2><p className={styles.help} role="status">로그인 상태를 확인하고 있습니다.</p></section>;
  if (!isLoggedIn || !session.loggedIn) return <section className={styles.card}><h2 className={styles.heading}>JD 요약</h2>
    <p className={styles.description}>로그인하면 내가 저장한 채용공고(JD)의 요구사항마다 이 자료를 견주어 요약해 볼 수 있습니다. 내 JD와 결과는 나만 보며, 지원자는 볼 수 없습니다.</p>
    <a className={styles.primaryLink} data-testid="jd-summary-login" href={recipientLoginHref} onClick={(event) => {
      event.preventDefault();
      window.location.assign(beginRecipientLogin(token));
    }}>로그인</a>
    <p className={styles.help}>로그인을 마치면 이 화면으로 돌아옵니다. 이 화면의 질의응답 대화는 새로 시작됩니다.</p>
  </section>;
  if (state.accessLost) return <section className={styles.card}><h2 className={styles.heading}>JD 요약</h2><p className={styles.alert} role="alert">{state.error ?? "접근 상태가 바뀌었습니다. 링크 또는 로그인을 다시 확인해 주세요."}</p></section>;
  return <JdSummaryContents key={model.viewId} model={model} state={state} showEvidence={showEvidence} />;
}

/** 계정·링크가 바뀌면 동의 창도 함께 해제한다. 이전 창의 답은 새 실행을 보내지 않는다. */
function JdSummaryContents({ model, state, showEvidence }: {
  model: JdSummaryModel; state: JdSummaryState; showEvidence: (location: SourceLocation) => void;
}) {
  const consent = useAiConsent();
  return <section className={styles.card} aria-label="JD 요약">
    <h2 className={styles.heading}>JD 요약</h2>
    <JdPicker state={state} model={model} />
    <div className={styles.help}>
      <p>최대 20개의 비어 있지 않은 줄·줄당 2,000자까지 사용할 수 있습니다. 한 줄이 요구사항 하나입니다.</p>
      <AiNoticeLine /><p>같은 JD로 다시 실행해도 새 실행으로 접수되며 하루 횟수를 사용합니다.</p>
    </div>
    <button className={styles.primary} data-testid="jd-summary-start" type="button" disabled={!state.selectedJd || state.accepting} onClick={() => void model.accept(consent.run)}>{state.accepting ? "접수 중…" : "새 요약 실행"}</button>
    {state.error && <p className={styles.alert} role="alert">{state.error}</p>}{state.notice && <p className={styles.help} role="status">{state.notice}</p>}
    <JdRunList state={state} model={model} />
    {state.selectedRun && <button className={styles.secondary} data-testid="jd-result-refresh" type="button" disabled={state.resultLoading} onClick={() => void model.selectRun(state.selectedRun!)}>상태 새로고침</button>}
    {state.resultLoading && <p className={styles.help} role="status">결과를 불러오고 있습니다.</p>}
    {state.result && state.selectedRun && <JdRunResult run={state.result} runId={state.selectedRun} showEvidence={showEvidence} />}
    {consent.dialog}
  </section>;
}
