// 기본 요약 항목 글의 되풀이된 원문 빼기(#698). 순수 함수다.
// 모델이 바꿔 쓴 문장 뒤에 인용한 줄을 글자 그대로 다시 붙여, 인용 상자의 원문과 같은 글이 항목 글에도 나온다
// (평가 기록 2026-11-12 「같은 글 되풀이」, 지시를 고쳐서는 풀리지 않았다). 지시는 두고 게이트를 지난 항목 글에서 그 부분만 뺀다.
// 인용(인용 상자·출처 단추)은 건드리지 않는다. 규칙과 한계는 docs/base-summary-repeats.md.
import type { AiSource, GatedItem } from '../ai-generation/ai-generation.types';

/**
 * 공백을 줄인 글이 이보다 짧은 조각은 원문과 우연히 겹친 것으로 보고 옮긴 글로 치지 않는다.
 * 떼고 남는 글도 이 길이 이상이어야 한다. 따옴표 인용의 QUOTE_MIN_LENGTH와 같은 값이다.
 */
export const REPEAT_MIN_LENGTH = 10;

/**
 * 문장이 끝난 자리의 후보: 「다」나 「다.」 바로 뒤가 공백인 곳. 모델은 바꿔 쓴 문장을 「…라고 적었다」처럼 맺고 마침표 없이 원문을 잇는다.
 * 후보 가운데 「다」 앞 글자가 문장을 맺는 꼴(closesSentence)인 곳만 문장 끝으로 본다.
 */
const SENTENCE_END = /다\.?(?=\s)/g;

/** 한글 음절 한 글자의 받침 번호를 구하는 값(유니코드 한글 음절 영역). 받침 ㄴ은 4, ㅆ은 20이다. */
const HANGUL_FIRST = 0xac00;
const HANGUL_COUNT = 11172;
const FINALS_PER_SYLLABLE = 28;
const FINAL_NIEUN = 4;
const FINAL_SSANG_SIOT = 20;

/**
 * 「다」 앞 글자가 문장을 맺는 꼴인가. 받침이 ㅆ(…했다·적었다)이나 ㄴ(…한다·된다)인 글자와 「니」(…입니다)·「이」(…이다)만 그렇게 본다.
 * 「캐나다」·「일하다 보니」·「보다」·「마다」와 홀로 쓴 「다」는 문장 끝이 아니다(거기서 자르면 문장이 끊긴다).
 */
function closesSentence(previous: string | undefined): boolean {
  if (previous === undefined) return false;
  if (previous === '니' || previous === '이') return true;
  const offset = previous.charCodeAt(0) - HANGUL_FIRST;
  if (offset < 0 || offset >= HANGUL_COUNT) return false;
  const final = offset % FINALS_PER_SYLLABLE;
  return final === FINAL_NIEUN || final === FINAL_SSANG_SIOT;
}

/** 공백 문자 묶음을 공백 하나로 줄이고 앞뒤 공백을 뗀다. 항목 글과 자료 원문에 같게 쓴다(PDF 줄바꿈을 넘어 옮긴 글도 찾는다). */
const collapseSpaces = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** 글의 꼬리 가운데 자료 원문에 글자 그대로 있는 가장 긴 것의 길이. 짧은 꼬리가 없으면 긴 꼬리도 없어서 이분 탐색한다. */
function longestCopiedTail(text: string, sourceTexts: readonly string[]): number {
  const isCopied = (length: number): boolean => {
    const tail = text.slice(text.length - length);
    return sourceTexts.some((source) => source.includes(tail));
  };
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (isCopied(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}

/**
 * 글 전체가 자료 원문을 옮긴 것인가. 끝에서부터 원문에 글자 그대로 있는 가장 긴 조각을 거듭 떼어 글이 다 없어지면 참이다.
 * 원문의 떨어진 여러 곳을 이어 붙인 글도 조각마다 REPEAT_MIN_LENGTH자 이상이면 참이다.
 */
function isCopiedFromSources(text: string, sourceTexts: readonly string[]): boolean {
  let rest = collapseSpaces(text);
  if (rest === '') return false;
  while (rest !== '') {
    const length = longestCopiedTail(rest, sourceTexts);
    if (length < REPEAT_MIN_LENGTH) return false;
    rest = rest.slice(0, rest.length - length).trimEnd();
  }
  return true;
}

/**
 * 옮긴 글이 자르려는 자리를 넘어 이어져 있는가. 앞 글의 마지막 낱말과 뒤 글의 첫머리가 자료 원문에 그대로 붙어 있으면 참이다.
 * 그런 자리는 되풀이가 시작하는 곳이 아니라 한 덩어리로 옮긴 글의 가운데다(「…우간다 봉사단에서 …」, 원문의 두 문장을 이어 옮긴 글).
 */
function continuesAcross(head: string, tail: string, sourceTexts: readonly string[]): boolean {
  const lastWord = collapseSpaces(head).split(' ').at(-1) ?? '';
  const joined = `${lastWord} ${collapseSpaces(tail).slice(0, REPEAT_MIN_LENGTH)}`;
  return sourceTexts.some((source) => source.includes(joined));
}

/**
 * 되풀이로 보려면 뒤 글의 낱말 가운데 앞 글에도 나오는 낱말이 이 수 이상이고 뒤 글 낱말의 이 비율 이상이어야 한다.
 * 사용 리뷰가 들어온 발행본의 되풀이 16개에서 가장 낮은 값이 7개 가운데 2개였다(docs/base-summary-repeats.md 「확인」).
 */
const REPEAT_MIN_SHARED_WORDS = 2;
const REPEAT_MIN_SHARED_RATIO = 0.25;

/** 낱말이 같은지는 첫 두 글자로 본다. 조사·어미가 달라도(운영입니다·운영이라고) 같은 낱말로 치려는 것이다. */
const WORD_STEM_LENGTH = 2;

/** 낱말 앞뒤에 붙은 문장 부호. */
const EDGE_MARKS = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/**
 * 뒤 글이 앞 글의 내용을 되풀이하는가. 뒤 글의 낱말(두 글자 이상) 가운데 첫 두 글자가 앞 글에도 나오는 낱말을 센다.
 * 한 문장의 앞부분과 뒷부분은 낱말이 겹치지 않아서(「작성자는 이전에 우간다」와 「교육 프로그램을 운영했습니다.」) 여기서 걸러진다.
 */
function repeatsHead(head: string, tail: string): boolean {
  const headText = collapseSpaces(head);
  const words = collapseSpaces(tail).split(' ').map((word) => word.replace(EDGE_MARKS, ''))
    .filter((word) => word.length >= WORD_STEM_LENGTH);
  const shared = words.filter((word) => headText.includes(word.slice(0, WORD_STEM_LENGTH))).length;
  return shared >= REPEAT_MIN_SHARED_WORDS && shared >= words.length * REPEAT_MIN_SHARED_RATIO;
}

/**
 * 항목 글이 「바꿔 쓴 문장 + 그 항목이 인용한 자료 원문을 글자 그대로 옮긴 부분」이면 바꿔 쓴 문장만 남긴 항목을, 아니면 받은 항목 그대로 돌려준다.
 * - 인용이 붙은 항목(CITED)만 보고, 그 항목이 인용한 근거의 글(사본 필드 하나 전체)에서만 찾는다.
 * - 문장이 끝난 자리마다 앞에서부터 본다. 뒷부분이 모두 옮긴 글이고 앞부분은 옮긴 글이 아닐 때 그 자리에서 자른다.
 *   앞부분도 옮긴 글이면(글 전체가 원문 그대로) 자르지 않는다. 떼면 요약 문장이 남지 않기 때문이다.
 * - 문장이 끝난 자리가 아니면 자르지 않는다. 한 문장의 끝부분만 원문과 같은 항목은 떼면 문장이 끊긴다.
 * - 옮긴 글이 그 자리를 넘어 이어져 있으면 자르지 않는다. 되풀이는 바꿔 쓴 문장 뒤에서 새로 시작하는 옮긴 글이다.
 * - 뒤 글이 앞 글의 내용을 되풀이하지 않으면 자르지 않는다. 원문과 같아도 앞에 없는 내용이면 요약의 일부다.
 */
export function dropCopiedSourceText(item: GatedItem, sources: readonly AiSource[]): GatedItem {
  if (item.kind !== 'CITED') return item;
  const citedIds = new Set(item.citations.map((citation) => citation.sourceId));
  const sourceTexts = sources.filter((source) => citedIds.has(source.sourceId)).map((source) => collapseSpaces(source.text));
  if (sourceTexts.length === 0) return item;
  for (const match of item.text.matchAll(SENTENCE_END)) {
    if (!closesSentence(item.text[match.index - 1])) continue;
    const cut = match.index + match[0].length;
    const head = item.text.slice(0, cut);
    const tail = item.text.slice(cut);
    if (collapseSpaces(head).length < REPEAT_MIN_LENGTH) continue;
    if (!isCopiedFromSources(tail, sourceTexts)) continue;
    if (continuesAcross(head, tail, sourceTexts)) continue;
    if (!repeatsHead(head, tail)) continue;
    if (isCopiedFromSources(head, sourceTexts)) return item;
    return { ...item, text: head.trimEnd() };
  }
  return item;
}
