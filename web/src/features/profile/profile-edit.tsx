"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useUnsavedChanges } from "@/components/auth/use-unsaved-changes";
import { accessTokenStore } from "@/lib/access-token";
import { routes } from "@/lib/routes";
import { LoadingState, LookupFailedState } from "@/components/status/status";
import { readProfile, updateProfile, profileErrors, sameProfile, isUnprocessedSave, unprocessedSaveMessages, type Profile } from "./profile-api";
import { ProfileFields } from "./profile-fields";
import { emptySkillEditor, pendingSkill, pendingSkillMessage, type SkillEditor } from "./skill-editor";
import { UNSAVED_MESSAGE, useUnsavedGuard } from "./use-unsaved-guard";
import { useFocusAfterSave } from "@/lib/focus-after-save";
import { profileSavedNotice } from "./saved-notice";
import authStyles from "@/components/auth/auth.module.css";
import styles from "./profile.module.css";

/**
 * 기존 프로필 수정(W02). 저장 성공·취소 후 상세 프로필로 돌아가고, 저장 실패 시 이 화면과 입력을 유지한다.
 * 최초 입력(/profile/setup)과 달리 취소가 있으며 이름이 저장된 회원만 이 화면에 들어온다(회원 경로 가드).
 * 저장 성공은 상세 화면이 「프로필을 저장했습니다.」로 알리도록 넘기고(`profileSavedNotice`), 저장 실패로 이 화면에 남으면
 * 저장하는 동안 잠갔던 단추 때문에 문서로 빠진 초점을 누른 곳으로 돌려준다(`useFocusAfterSave`, #680).
 */
export function ProfileEdit() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [initial, setInitial] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [skillEditor, setSkillEditor] = useState<SkillEditor>(emptySkillEditor);
  const pending = useRef<AbortController | null>(null);
  // 저장본과 다른 입력에 더해, 기술 입력칸의 미확정 변경(#469)도 저장하지 않은 입력으로 본다.
  const dirty = profile !== null && initial !== null
    && (!sameProfile(profile, initial) || pendingSkill(profile.skills, skillEditor) !== null) && !saved;
  /** 앞선 저장 요청의 결과를 아직 모르는지. 다음 요청이 처리되지 않았을 때(연장 뒤 거부·재인증 거부·보내지 않음) 이 안내를 지우지 않는다. */
  const uncertain = useRef(false);
  useEffect(() => {
    const abort = new AbortController();
    const session = accessTokenStore.get();
    void readProfile(api, abort.signal).catch(() => null).then(value => {
      if (abort.signal.aborted || accessTokenStore.get() !== session) return;
      if (!value) { setFailed(true); return; }
      setProfile(value); setInitial(value); setFailed(false);
    });
    return () => abort.abort();
  }, [attempt]);
  useEffect(() => () => pending.current?.abort(), []);
  useUnsavedGuard(dirty);
  // 로그아웃·[다시 로그인] 전 미저장 확인(#287)에 같은 판정을 알린다.
  useUnsavedChanges(dirty);
  const rememberFocus = useFocusAfterSave(busy);

  async function submit() {
    if (!profile || busy || saved) return;
    // 기술 입력칸에 반영하지 않은 변경이 있으면 저장 요청을 보내지 않고 입력을 둔 채 [추가]·[수정]을 안내한다(#469).
    const unconfirmed = pendingSkillMessage(profile.skills, skillEditor);
    if (unconfirmed) { setErrors([unconfirmed]); return; }
    const invalid = profileErrors(profile);
    if (invalid.length) { setErrors(invalid); return; }
    setBusy(true); setErrors([]);
    const abort = new AbortController(); pending.current = abort;
    const session = accessTokenStore.get();
    const current = () => !abort.signal.aborted && accessTokenStore.get() === session;
    try {
      const result = await updateProfile(api, profile, { isCurrent: current, signal: abort.signal });
      if (result === "cancelled") return;
      if (isUnprocessedSave(result)) {
        // 이번 요청은 처리되지 않았다(연장 뒤 거부·재인증 거부·보내지 않음). 입력을 두고 다시 누르게 하며, 앞선 요청의 결과 불명 안내는 남긴다.
        setErrors(unprocessedSaveMessages(result, uncertain.current)); return;
      }
      if (result === "save-failed") {
        uncertain.current = true;
        setErrors(["저장 결과를 확인하지 못했습니다. 입력을 유지했습니다. 다시 시도해 주세요."]); return;
      }
      uncertain.current = false;
      setSaved(true);
      profileSavedNotice.leave();
      router.replace(routes.profile);
    } finally { if (current()) setBusy(false); }
  }
  function cancel() {
    if (busy) return;
    if (dirty && !window.confirm(UNSAVED_MESSAGE)) return;
    router.replace(routes.profile);
  }

  if (!profile) {
    return <main className={`${authStyles.page} ${authStyles.accountPage}`}>
      {failed
        ? <>
          <LookupFailedState title="프로필을 불러오지 못했습니다" onRetry={() => { setFailed(false); setAttempt(n => n + 1); }} />
          <p className={styles.backRow}><Link href={routes.profile}>돌아가기</Link></p>
        </>
        : <LoadingState>프로필을 불러오고 있습니다.</LoadingState>}
    </main>;
  }
  return <main className={`${authStyles.page} ${authStyles.accountPage}`}><div className={authStyles.panel}>
    <h1 className={authStyles.title}>프로필 수정</h1>
    <p className={authStyles.lead}>서비스에 저장된 프로필을 불러왔습니다. 표시 이름만 필수입니다.</p>
    <form onSubmit={event => { event.preventDefault(); rememberFocus(); void submit(); }} noValidate>
      <ProfileFields profile={profile} disabled={busy || saved} onChange={setProfile} skillEditor={skillEditor} onSkillEditorChange={setSkillEditor} />
      {errors.length > 0 && <div className={authStyles.error} role="alert">{errors.map(message => <p key={message}>{message}</p>)}</div>}
      <div className={styles.formActions}>
        <button className={styles.secondaryButton} type="button" disabled={busy || saved} onClick={cancel}>취소</button>
        <button className={authStyles.submit} type="submit" disabled={busy || saved}>{busy ? "처리 중" : "저장"}</button>
      </div>
    </form>
  </div></main>;
}
