import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createProfileSavedNotice, PROFILE_SAVED_TEXT } from '../src/features/profile/saved-notice.ts';

// 프로필 수정의 저장 성공을 상세 화면에 한 번만 넘긴다(#680). 실제 브라우저·화면 낭독기 검증이 아니다.

test('프로필 저장 안내: 남긴 표시는 한 번만 꺼내지고, 남기지 않았으면 없다', () => {
  const notice = createProfileSavedNotice();
  assert.equal(notice.take(), false);
  notice.leave();
  assert.equal(notice.take(), true);
  assert.equal(notice.take(), false);
  notice.leave(); notice.leave();
  assert.equal(notice.take(), true);
  assert.equal(notice.take(), false);
  assert.equal(PROFILE_SAVED_TEXT, '프로필을 저장했습니다.');
});

test('연결: 수정 화면은 저장 성공 때만 표시를 남기고, 상세 화면은 늘 그려 둔 안내 칸에 글을 넣고 초점을 제목에 둔다', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const edit = read('../src/features/profile/profile-edit.tsx');
  assert.equal(edit.match(/profileSavedNotice\.leave\(\)/g)?.length, 1);
  assert.match(edit, /setSaved\(true\);\n\s+profileSavedNotice\.leave\(\);\n\s+router\.replace\(routes\.profile\);/);
  assert.match(edit, /useFocusAfterSave\(busy\)/);
  assert.match(edit, /onSubmit=\{event => \{ event\.preventDefault\(\); rememberFocus\(\); void submit\(\); \}\}/);
  const detail = read('../src/features/profile/profile-detail.tsx');
  assert.match(detail, /useEffect\(\(\) => \{ if \(profileSavedNotice\.take\(\)\) handed\.current = true; \}, \[\]\);/);
  assert.match(detail, /<p className=\{styles\.savedNotice\} role="status"[^>]*>\{savedNotice \? PROFILE_SAVED_TEXT : ""\}<\/p>/);
  assert.match(detail, /<h1 ref=\{headingRef\} tabIndex=\{-1\}/);
  // 초점을 먼저 옮기고 안내 글은 그 뒤에 넣는다(같은 순간에 하면 NVDA가 안내를 읽지 않았다).
  assert.match(detail, /headingRef\.current\?\.focus\(\);\n\s+const timer = window\.setTimeout\(\(\) => \{ handed\.current = false; setSavedNotice\(true\); \}, SAVED_NOTICE_DELAY_MS\);\n\s+return \(\) => window\.clearTimeout\(timer\);/);
  assert.match(detail, /const SAVED_NOTICE_DELAY_MS = 300;/);
});
