// 다른 화면의 저장소 안내(#687 홈·GitHub 연동)가 따라 쓰는 저장소 관리 화면의 이름과 글자를 그 화면 코드에서 읽는다.
// 저장소 관리의 이름·글자가 바뀌면 그 안내를 확인하는 시험이 함께 실패해, 안내가 옛 이름으로 남지 않게 한다.
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../src/features/repository-management/${file}`, import.meta.url), 'utf8');
const management = read('repository-management.tsx');
const panels = read('repository-panels.tsx');
const pick = (source, pattern, what) => {
  const found = source.match(pattern);
  if (!found) throw new Error(`저장소 관리 코드에서 ${what}을 찾지 못했다`);
  return found[1];
};

export const repositoryManagementText = {
  /** 영역 제목 「저장소 관리」 */
  area: pick(management, /className=\{styles\.areaTitle\}>([^<]+)</, '영역 제목'),
  /** 탭 이름 「등록된 저장소」 */
  registeredTab: pick(management, /id: "registered", label: "([^"]+)"/, '「등록된 저장소」 탭 이름'),
  /** 이력이 없는 행의 단추 [분석 요청](화면 낭독기용 저장소 이름 뒤의 보이는 글자) */
  requestButton: pick(panels, /data-control="request".*?>\{who\}([^<]+)<\/button>/, '[분석 요청] 단추 이름'),
  /** 재연결 필요 안내 「GitHub 연동을 다시 확인해야 …」의 저장소 부분 */
  reauthClause: pick(panels, /"GitHub 연동을 다시 확인해야 ([^"]+)"/, '재연결 안내의 저장소 부분'),
};
