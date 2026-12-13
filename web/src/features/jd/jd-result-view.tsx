import { DEADLINE_TEXT, EMPTY_TEXT, NO_SOURCES_TEXT, REQUIREMENT_FAILED_TEXT, type JdGatedItem, type JdRequirement, type JdRun, type SourceLocation } from "./jd-types";
import styles from "./jd-summary.module.css";

/**
 * 결과 항목 하나. 받은 화면의 AI 요약·질의응답 항목(rag-answer `GatedItemView`)과 같은 모양이다: 글 → 꼬리표 → 인용 원문과 출처 단추.
 * 근거에 따른 항목(CITED)은 꼬리표를 붙이지 않고 인용으로 구별한다. AI 해석·서버 안내만 글 뒤에 꼬리표를 둔다.
 */
export function JdItemView({ item, showEvidence }: { item: JdGatedItem; showEvidence: (location: SourceLocation) => void }) {
  return <li className={styles.item}>
    <span className={styles.itemText}>{item.text}</span>
    {item.kind !== "CITED" && <span className={styles.label}>{item.kind === "SERVER_NOTICE" ? "서버 안내" : "AI 해석"}</span>}
    {item.citations.map((citation, index) => <blockquote key={`${citation.sourceId}-${index}`} className={styles.quote}>
      {citation.quote}
      <span className={styles.source}>
        <span className={styles.sourceLabel}>{citation.sourceLabel}</span>
        <button className={styles.sourceButton} data-testid="jd-evidence" type="button" onClick={() => showEvidence(citation.location)}>원문에서 확인</button>
      </span>
    </blockquote>)}
  </li>;
}

/**
 * 요구사항 하나. 좁은 오른쪽 칸에서 세 칸을 옆으로 나누면 한 줄에 몇 글자밖에 들어가지 않아 위에서 아래로 쌓는다.
 * 이 화면을 읽는 사람은 면접관이라 「면접 질문 → 자료로 확인되지 않는 점 → 근거」 차례다. 원문 줄이 이 묶음의 제목 자리다.
 */
export function JdRequirementResult({ requirement: row, showEvidence }: { requirement: JdRequirement; showEvidence: (location: SourceLocation) => void }) {
  // 검색 조각 0개의 고정 안내만 원문 옆으로 옮긴다. U2의 다른 서버 안내는 해당 칸에 보존한다.
  const isNoSourcesNotice = (item: JdGatedItem) => item.kind === "SERVER_NOTICE" && item.jdRole === "UNCONFIRMED" && item.text === NO_SOURCES_TEXT;
  const noSourcesNotice = row.unconfirmedPoints.find(isNoSourcesNotice);
  // 면접관이 면접 자리에서 바로 쓰는 것부터 둔다: 물어볼 질문 → 그 질문이 나온 빈 곳 → 자료가 보여 주는 근거.
  const columns = [ ["면접 질문", row.interviewQuestions], ["자료로 확인되지 않는 점", row.unconfirmedPoints.filter((item) => !isNoSourcesNotice(item))], ["근거", row.evidenceItems] ] as const;
  const hasItems = columns.some(([, items]) => items.length > 0);
  return <section className={styles.requirement} aria-label={`요구사항 ${row.requirementIndex + 1}`}>
    <h4 className={styles.requirementHead}>요구사항 {row.requirementIndex + 1} · 원문 {row.sourceLineNumber}줄</h4>
    <div className={styles.originalRow}>
      <p className={styles.original}>{row.jdLine}</p>
      {noSourcesNotice && <p className={styles.notice}><span className={styles.label}>서버 안내</span> {noSourcesNotice.text}</p>}
    </div>
    {row.status === "PENDING" && <p className={styles.notice} role="status">처리 중입니다.</p>}
    {row.status === "FAILED" && <p className={styles.notice}>{row.failureCode === "DEADLINE_EXCEEDED" ? DEADLINE_TEXT : REQUIREMENT_FAILED_TEXT}</p>}
    {row.status === "DONE" && row.resultKind === "EMPTY" && <p className={styles.notice}>{EMPTY_TEXT}</p>}
    {/* 처리 중·실패·결과 없음에서 세 칸이 모두 비면 위의 한 줄로 충분하다. 칸마다 「표시할 내용이 없습니다」를 되풀이하지 않는다. */}
    {(hasItems || (row.status === "DONE" && row.resultKind === "CONTENT")) && columns.map(([label, items]) => <section key={label} className={styles.group}>
      <h5 className={styles.groupHead}>{label}</h5>
      {items.length ? <ul className={styles.items}>{items.map((item, index) => <JdItemView key={index} item={item} showEvidence={showEvidence} />)}</ul>
        : <p className={styles.notice}>표시할 내용이 없습니다.</p>}
    </section>)}
  </section>;
}

export function JdRunResult({ run, runId, showEvidence }: { run: JdRun; runId: string; showEvidence: (location: SourceLocation) => void }) {
  const hasFailed = run.requirements.some((row) => row.status === "FAILED");
  const hasDone = run.requirements.some((row) => row.status === "DONE");
  return <section className={styles.result} aria-label="JD 요약 결과">
    <h3 className={styles.subHeading}>요약 결과</h3><p className={styles.help}>실행 ID: {runId}</p>
    {run.status === "PENDING" && <p role="status">처리 중입니다. 상태 새로고침으로 확인해 주세요.</p>}
    {run.failureCode === "DEADLINE_EXCEEDED" && <p>{DEADLINE_TEXT}</p>}
    {run.status === "FAILED" && run.failureCode !== "DEADLINE_EXCEEDED" && <p>요약 처리를 완료하지 못했습니다.</p>}
    {hasFailed && hasDone && <p>일부 요구사항을 처리하지 못했습니다.</p>}
    {run.status === "DONE" && !run.requirements.some((row) => row.resultKind === "CONTENT") && <p>{EMPTY_TEXT}</p>}
    {run.requirements.map((row) => <JdRequirementResult key={row.requirementIndex} requirement={row} showEvidence={showEvidence} />)}
  </section>;
}
