import { useFocusAfterSave } from "../../lib/focus-after-save.ts";
import type { JdManagementModel, JdManagementState } from "./jd-management-model";
import styles from "./jd.module.css";
import { usePcLayout } from "../../lib/pc-layout";

/** 목록의 수정 시각. 서버 값(ISO)을 읽는 사람의 시간대로 보인다. 날짜로 읽히지 않으면 받은 글자를 그대로 둔다. */
const dateText = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });
};

/**
 * `pc`는 PC 배치(760px 이상)인지다. 시험에서만 넘기고 화면에서는 폭으로 정한다.
 * PC에서는 [목록 새로고침]이 제목 줄 오른쪽, [새 JD 작성]이 그 아래라서 마크업도 그 순서로 둔다(화면 순서 = Tab 순서).
 */
export function JdList({ state, model, pc }: { state: JdManagementState; model: JdManagementModel; pc?: boolean }) {
  const measuredPc = usePcLayout();
  const pcLayout = pc ?? measuredPc;
  const busy = state.editState === "saving" || state.deleting;
  const newButton = <button key="new" className={styles.newButton} data-testid="jd-new" type="button" disabled={busy} onClick={() => void model.select(null)}>새 JD 작성</button>;
  const refreshButton = <button key="refresh" className={styles.refreshButton} data-testid="jd-list-refresh" type="button" disabled={state.listState === "loading"} onClick={() => void model.load()}>목록 새로고침</button>;
  return <section aria-label="저장한 JD" className={`${styles.card} ${styles.listCard}`}>
    <h2>저장한 JD</h2>
    <div className={`${styles.actions} ${styles.listActions}`}>
      {pcLayout ? [refreshButton, newButton] : [newButton, refreshButton]}
    </div>
    {state.listState === "loading" && <p role="status">JD 목록을 불러오고 있습니다.</p>}
    {state.listState === "ready" && state.list.length === 0 && <p>저장한 JD가 없습니다. 새 JD를 작성해 주세요.</p>}
    {state.listError && <p role="alert">{state.listError}</p>}
    <ul className={styles.list}>{state.list.map((jd) => <li key={jd.jdId}>
      <button data-testid="jd-list-select" type="button" disabled={busy} aria-pressed={state.selectedId === jd.jdId} onClick={() => void model.select(jd.jdId)}>{jd.title}</button>
      <small>수정 <time dateTime={jd.updatedAt}>{dateText(jd.updatedAt)}</time></small>
    </li>)}</ul>
    {state.nextCursor && <button className={styles.moreButton} data-testid="jd-list-more" type="button" disabled={state.moreBusy || state.listState === "loading"} onClick={() => void model.load(true)}>다음 JD 보기</button>}
  </section>;
}

export function DeleteJdConfirm({ state, model }: { state: JdManagementState; model: JdManagementModel }) {
  if (!state.deleteOpen) return null;
  return <section role="group" data-testid="jd-delete-confirmation" aria-label="JD 삭제 확인" className={styles.warning}>
    <p>이 JD와 관련 요약 기록이 함께 삭제됩니다. 삭제하시겠습니까?</p>
    <div className={styles.actions}>
      <button data-testid="jd-delete-confirm" type="button" disabled={state.deleting} onClick={() => void model.remove()}>{state.deleting ? "삭제 중…" : "삭제 확인"}</button>
      <button data-testid="jd-delete-cancel" type="button" disabled={state.deleting} onClick={() => model.confirmDelete(false)}>취소</button>
    </div>
  </section>;
}

/** 저장하는 동안 잠갔던 칸·단추 때문에 문서로 빠진 초점은 저장이 끝나면 누른 곳으로 돌려준다(`useFocusAfterSave`). */
export function JdEditor({ state, model, canUpdate }: { state: JdManagementState; model: JdManagementModel; canUpdate: boolean }) {
  const rememberFocus = useFocusAfterSave(state.editState === "saving");
  if (!state.editorOpen) return <section className={styles.card}><p>JD를 선택하거나 새로 작성해 주세요.</p></section>;
  const busy = state.editState === "saving" || state.deleting || state.editState === "loading";
  return <section className={styles.card} aria-label="JD 편집">
    <h2>{state.selectedId ? "JD 편집" : "새 JD 작성"}</h2>
    <p>제목 200자·본문 20,000자까지 입력할 수 있습니다. 입력을 자동으로 잘라내지 않습니다.</p>
    {state.editState === "loading" && <p role="status">JD를 불러오고 있습니다.</p>}
    <form data-testid="jd-editor-form" onSubmit={(event) => { event.preventDefault(); rememberFocus(); void model.save(); }}>
      <label className={styles.field}>제목
        <input data-testid="jd-title" value={state.draft.title} disabled={busy} onChange={(e) => model.change({ ...state.draft, title: e.target.value })} />
      </label>
      <label className={styles.field}>본문
        <textarea data-testid="jd-body" rows={14} value={state.draft.body} disabled={busy} onChange={(e) => model.change({ ...state.draft, body: e.target.value })} />
      </label>
      <p className={styles.help}>제목 {state.draft.title.length}/200 · 본문 {state.draft.body.length}/20,000 (일부 문자는 여러 자로 계산됩니다)</p>
      {state.editError && <p role="alert">{state.editError}</p>}
      {state.editState === "saved" && <p role="status">저장되었습니다.</p>}
      {state.selectedId && !canUpdate && <p>기존 JD 수정 기능을 준비하고 있습니다.</p>}
      <JdEditorActions state={state} model={model} canUpdate={canUpdate} busy={busy} />
    </form>
    <DeleteJdConfirm state={state} model={model} />
  </section>;
}

/** 편집 칸 아래 단추 줄. PC에서는 [JD 삭제]가 왼쪽, [저장]이 오른쪽이라 마크업도 그 순서로 둔다. `pc`는 `JdList`와 같다. */
export function JdEditorActions({ state, model, canUpdate, busy, pc }: { state: JdManagementState; model: JdManagementModel; canUpdate: boolean; busy: boolean; pc?: boolean }) {
  const measuredPc = usePcLayout();
  const pcLayout = pc ?? measuredPc;
  const saveButton = <button key="save" data-testid="jd-save" type="submit" disabled={busy || (!!state.selectedId && !canUpdate)}>{state.editState === "saving" ? "저장 중…" : "저장"}</button>;
  const deleteButton = state.selectedId ? <button key="delete" data-testid="jd-delete-open" type="button" disabled={busy} onClick={() => model.confirmDelete(true)}>JD 삭제</button> : null;
  return <div className={`${styles.actions} ${styles.editorActions}`}>
    {pcLayout ? [deleteButton, saveButton] : [saveButton, deleteButton]}
  </div>;
}
