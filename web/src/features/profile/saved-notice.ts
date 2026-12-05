/**
 * 프로필 수정의 저장 성공을 상세 프로필(/profile)에 한 번만 넘긴다(#680).
 *
 * 수정 화면은 저장되면 안내 없이 상세로 옮겨서, 화면 낭독기 사용자는 저장됐는지 들을 수 없었다.
 * 이 모듈 안 메모리에만 둔다. 주소·브라우저 저장소에 두지 않아 새로 고침·다시 열기에서는 보이지 않는다.
 * 상세 화면이 열릴 때마다 꺼내 지우므로, 남긴 표시가 나중에 연 화면에 늦게 보이지 않는다.
 */
export const PROFILE_SAVED_TEXT = "프로필을 저장했습니다.";

export type ProfileSavedNotice = {
  /** 저장 성공 뒤 상세로 옮기기 직전에 남긴다. */
  leave: () => void;
  /** 상세 화면을 열 때 한 번 꺼낸다. 꺼내면 늘 지운다. */
  take: () => boolean;
};

export function createProfileSavedNotice(): ProfileSavedNotice {
  let pending = false;
  return {
    leave: () => { pending = true; },
    take: () => { const had = pending; pending = false; return had; },
  };
}

export const profileSavedNotice = createProfileSavedNotice();
