import { isGithubSourceUrl } from "./github-source-url.ts";

/**
 * 작성자 설명 속 GitHub 링크의 이름(새 Catch NC1 GithubLinkName, BR2.1~BR2.8, 계약 C7).
 * 링크 찾기는 `splitGithubLinks` 그대로이고, 이름은 원래 주소 글자만으로 화면에서 계산한다. 네트워크를 쓰지 않고 저장된 글·API 응답을 바꾸지 않는다(BR2.8).
 * React·화면 모듈을 불러오지 않는 순수 함수다. NC2가 이 파일에 본인 커밋 표지 판정(`ownCommitsOf`·`isOwnCommitLink`, BR4.1~BR4.3)을 더했다.
 */

/** 이름에서 지울 글자: 제어(Cc)와 보이지 않는 서식(Cf). 줄바꿈·탭·영폭 공백·방향 바꿈·BOM을 포함한다(보안 설계 1.3, NFR5.2). */
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;
const COMMIT_ID = /^[0-9a-f]{7,40}$/i;
const LINE_RANGE = /^#L(\d+)-L(\d+)$/;
const SINGLE_LINE = /^#L(\d+)$/;
/** 커밋 화면의 바뀐 줄 주소 조각. 파일 자리는 경로의 SHA-256(64자)이고, 범위는 한쪽(L 또는 R)만 받는다. */
const DIFF_LINES = /^#diff-[0-9a-f]{64}(?:([LR])(\d+)|([LR])(\d+)-([LR])(\d+))$/;

const clean = (text: string) => text.replace(INVISIBLE, "");

/** 경로 마디 하나를 이름에만 풀어 쓴다. 풀리지 않는 마디는 원문 그대로다(BR2.5). */
function decoded(segment: string): string {
  try { return decodeURIComponent(segment); } catch { return segment; }
}

const branchLabel = (revision: string) => `브랜치 ${clean(decoded(revision))}`;

/** 파일·폴더 링크의 판본 자리: 16진수 7~40자면 「판본 앞 7자(소문자)」, 그 밖은 브랜치 이름이다(BR2.3). */
function revisionLabel(revision: string): string {
  return COMMIT_ID.test(revision) ? `판본 ${revision.slice(0, 7).toLowerCase()}` : branchLabel(revision);
}

type Parsed = { owner: string; repository: string; kind: string; rest: string[]; hash: string };

/** 포트가 없고 경로가 `소유자/저장소/종류/…`인 주소만 읽는다. 그 밖은 null(주소 전체로 보임, 보안 설계 1.3의 1단계). */
function parse(url: string): Parsed | null {
  if (!isGithubSourceUrl(url) || /^https:\/\/github\.com:/i.test(url)) return null;
  const parsed = new URL(url);
  if (parsed.port !== "") return null;
  const segments = parsed.pathname.slice(1).split("/");
  // 한글 앞에서 끊긴 주소(`…/src/`)처럼 끝의 빗금 하나는 마디로 치지 않는다(AC2.3.2).
  if (segments.length > 1 && segments.at(-1) === "") segments.pop();
  if (segments.length < 3 || segments.some((segment) => segment.length === 0)) return null;
  const [owner, repository, kind, ...rest] = segments;
  return { owner, repository, kind, rest, hash: parsed.hash };
}

/**
 * 커밋 화면 바뀐 줄 조각의 이름(「바뀐 줄 16–23」·「이전 줄 16」). 조각이 없으면 "", 표 밖 꼴(L·R 섞임, 줄 번호 없는 `#diff-…`)이면 null.
 * Step 15 확인 중 팀장 발견(2026-11-10): 줄 고정 주소보다 커밋 화면 주소가 얻기 쉽다. 이 주소에는 파일 이름이 없다.
 */
function commitLines(hash: string): string | null {
  if (hash === "") return "";
  const match = DIFF_LINES.exec(hash);
  if (!match) return null;
  const [side, from, to] = match[1] ? [match[1], match[2], null] : match[3] === match[5] ? [match[3], match[4], match[6]] : [null, null, null];
  if (side === null) return null;
  return `${side === "R" ? "바뀐 줄" : "이전 줄"} ${to === null ? from : `${from}–${to}`}`;
}

/**
 * 커밋 링크의 이름. 커밋 식별값은 사람이 읽어서 뜻을 얻는 글자가 아니라 이름에 두지 않는다(#672, 2026-12-01 팀장 결정):
 * 커밋은 「커밋」, 커밋 화면 바뀐 줄은 「바뀐 줄 16–23」이다. 정확한 커밋은 원래 주소(`href`·`title`)에 있고 본인 커밋인지는 표지가 알린다.
 * 파일·폴더 링크의 「판본 …」은 남긴다. 표지가 판본 이름 바로 뒤에 있어야 '이 판본이 본인 커밋'으로 읽히기 때문이다(FR10.5).
 * 커밋 자리가 식별값 꼴이 아니면(브랜치 이름) 지금처럼 「브랜치 main」을 앞에 둔다.
 */
function commitName(revision: string, lines: string): string {
  if (COMMIT_ID.test(revision)) return lines === "" ? "커밋" : lines;
  return lines === "" ? branchLabel(revision) : `${branchLabel(revision)} · ${lines}`;
}

/** 표의 꼴과 정확히 맞는 주소의 이름 본체(BR2.2). 질의는 보지 않는다. 맞지 않으면 null. */
function nameBody({ kind, rest, hash }: Parsed): string | null {
  if (kind === "commit") {
    // NC2의 본인 커밋 표지는 이름을 나누지 않고 링크 요소 밖, 링크 전체 뒤에 붙는다(바뀐 줄이 있어도 같다, NC2 기능 설계 Q3 B·BR4.4).
    const lines = rest.length === 1 ? commitLines(hash) : null;
    return lines === null ? null : commitName(rest[0], lines);
  }
  if (kind === "pull") return rest.length === 1 && /^\d+$/.test(rest[0]) && hash === "" ? `PR #${rest[0]}` : null;
  if ((kind !== "blob" && kind !== "tree") || rest.length < 2) return null;
  const leaf = clean(decoded(rest[rest.length - 1]));
  if (leaf.length === 0) return null;
  const revision = revisionLabel(rest[0]);
  if (hash === "") return `${leaf} · ${revision}`;
  if (kind === "tree") return null;
  const range = LINE_RANGE.exec(hash);
  if (range) return `${leaf} · L${range[1]}–${range[2]} · ${revision}`;
  const line = SINGLE_LINE.exec(hash);
  return line ? `${leaf} · L${line[1]} · ${revision}` : null;
}

/**
 * 링크 이름(BR2.2~BR2.5). 표의 꼴과 맞지 않는 주소(포트·다른 조각·뒤 경로·경로 없는 `/tree/main` 등)는 주소 전체다.
 * 링크의 저장소가 근거 저장소와 대소문자 무시로 다르면 앞에 「소유자/저장소 · 」를 붙인다. 근거 저장소를 모르면 붙이지 않는다(BR2.4).
 * 이름은 보이는 글자일 뿐이고 링크 대상(`href`)은 늘 원래 주소다.
 */
export function githubLinkName(url: string, evidenceRepository: string | null): string {
  const parsed = parse(url);
  const body = parsed === null ? null : nameBody(parsed);
  if (parsed === null || body === null) return url;
  const repository = `${parsed.owner}/${parsed.repository}`;
  if (evidenceRepository === null || repository.toLowerCase() === evidenceRepository.toLowerCase()) return body;
  const prefix = clean(`${decoded(parsed.owner)}/${decoded(parsed.repository)}`);
  return `${prefix} · ${body}`;
}

/** 근거 저장소: Catch 근거 가운데 GitHub 주소인 첫 근거 주소의 `소유자/저장소`. 그런 근거가 없거나 저장소를 읽을 수 없으면 null(BR2.4). */
export function evidenceRepositoryOf(sourceUrls: readonly string[]): string | null {
  const first = sourceUrls.find(isGithubSourceUrl);
  if (first === undefined) return null;
  const [owner, repository] = new URL(first).pathname.slice(1).split("/");
  return owner && repository ? `${owner}/${repository}` : null;
}

/** 표지 판정에 쓰는 본인 커밋 하나(새 Catch NC2 OwnCommitReference). 화면에서만 만들고 저장하지 않는다. */
export type OwnCommit = { repository: string; commitId: string };

const FULL_COMMIT_ID = /^[0-9a-f]{40}$/i;

/**
 * 본인 커밋 목록(NC2 BR4.1). 사본 근거 가운데 `ownCommit === true`이고 주소가 GitHub 커밋 주소(`/<소유자>/<저장소>/commit/<16진수 40자>`)인 근거만
 * (「소유자/저장소」, 소문자 40자 식별값)으로 담는다. 같은 (저장소, 식별값)은 대소문자 무시로 하나만 둔다. ownCommit이 없는 옛 사본 근거는 담지 않는다.
 */
export function ownCommitsOf(evidence: readonly { sourceUrl: string; ownCommit?: boolean }[]): OwnCommit[] {
  const commits = new Map<string, OwnCommit>();
  for (const item of evidence) {
    if (item.ownCommit !== true) continue;
    const parsed = parse(item.sourceUrl);
    if (parsed === null || parsed.kind !== "commit" || parsed.rest.length !== 1 || !FULL_COMMIT_ID.test(parsed.rest[0])) continue;
    const commit = { repository: `${parsed.owner}/${parsed.repository}`, commitId: parsed.rest[0].toLowerCase() };
    const key = `${commit.repository.toLowerCase()} ${commit.commitId}`;
    if (!commits.has(key)) commits.set(key, commit);
  }
  return [...commits.values()];
}

/**
 * 작성자 설명 속 링크에 「이 작업의 본인 커밋」 표지를 붙일지(NC2 BR4.2·BR4.3).
 * 링크 이름 표의 판본·커밋 꼴(파일 줄·파일·폴더·커밋·커밋 화면 바뀐 줄)이고 판본이 16진수 7~40자일 때만 본다. PR 링크·브랜치 판본·표 밖 꼴은 거짓이다.
 * 저장소가 대소문자 무시로 같고 식별값이 링크 판본(소문자)으로 시작하는 본인 커밋이 정확히 하나일 때만 참이다. 줄 범위는 보지 않는다.
 */
export function isOwnCommitLink(url: string, ownCommits: readonly OwnCommit[]): boolean {
  const parsed = parse(url);
  if (parsed === null || !["blob", "tree", "commit"].includes(parsed.kind) || nameBody(parsed) === null) return false;
  const revision = parsed.rest[0];
  if (!COMMIT_ID.test(revision)) return false;
  const repository = `${parsed.owner}/${parsed.repository}`.toLowerCase();
  const prefix = revision.toLowerCase();
  return ownCommits.filter((commit) => commit.repository.toLowerCase() === repository && commit.commitId.startsWith(prefix)).length === 1;
}
