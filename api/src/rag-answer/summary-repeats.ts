// 기본 요약 항목 글의 되풀이된 원문 빼기(#698). 순수 함수다.
// 모델이 바꿔 쓴 문장 뒤에 인용한 줄을 글자 그대로 다시 붙여, 인용 상자의 원문과 같은 글이 항목 글에도 나온다
// (평가 기록 2026-11-12 「같은 글 되풀이」, 지시를 한 번 고쳐서는 풀리지 않았다). 지시는 두고 게이트를 지난 항목 글에서 그 부분만 뺀다.
// 인용(인용 상자·출처 단추)은 건드리지 않는다. 규칙과 한계는 docs/base-summary-repeats.md.
import type { AiSource, GatedItem, ItemCitation, SourceLocation } from '../ai-generation/ai-generation.types';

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
 * 문장 끝 부호(뒤가 공백이나 글 끝인 「.」「!」「?」)를 뗀 글. 줄 끝이든 줄 가운데든 뗀다.
 * 모델이 원문의 문장 끝 부호를 빼거나 더하고 이은 글도 같은 글로 보려는 것이다.
 */
const withoutStops = (text: string): string => text.replace(/[.!?](?= |$)/g, '');

/** 앞 글의 마지막 낱말. 문장 끝 부호는 뗀다(「제거했다.」 → 「제거했다」). */
const lastWordOf = (head: string): string => withoutStops(collapseSpaces(head).split(' ').at(-1) ?? '');

/**
 * 옮긴 글이 자르려는 자리를 넘어 이어져 있는가. 글 가운데 하나에서 뒤 글의 첫머리 바로 앞 낱말이 앞 글의 마지막 낱말로 끝나거나
 * 그 낱말로 시작하면 참이다. 그런 자리는 되풀이가 시작하는 곳이 아니라 한 덩어리로 옮긴 글의 가운데다
 * (「…우간다 봉사단에서 …」, 원문의 두 문장을 이어 옮긴 글).
 * 「시작하면」은 모델이 그 낱말의 조사·어미를 빼고 옮긴 글이다(「우간다에서 현지 …」 → 「우간다 현지 …」). PDF에서 그 낱말 뒤로 줄이 바뀌어
 * 뒤 글이 줄의 처음(문장 첫머리로 치는 자리)에서 시작해도 여기서 걸러진다. 앞 글의 마지막 낱말은 맺는 꼴 글자와 「다」로 두 글자 이상이다.
 * 글 쪽 낱말과 앞 글의 마지막 낱말은 앞뒤에 붙은 괄호·따옴표 같은 부호를 떼기 전과 뗀 꼴로 모두 견준다(「아프리카(우간다)」와 「우간다」,
 * 「(우간다」와 「(우간다」). texts는 withoutStops를 거친 글이다.
 */
function continuesAcross(head: string, tail: string, texts: readonly string[]): boolean {
  const lastWord = lastWordOf(head);
  const lastWords = [lastWord, trimMarks(lastWord)].filter((word) => word !== '');
  const opening = ` ${withoutStops(collapseSpaces(tail).slice(0, REPEAT_MIN_LENGTH))}`;
  return texts.some((text) => {
    for (let at = text.indexOf(opening); at !== -1; at = text.indexOf(opening, at + 1)) {
      const before = text.slice(text.lastIndexOf(' ', at - 1) + 1, at);
      if ([before, trimMarks(before)].some((word) => lastWords.some((last) => word.endsWith(last) || word.startsWith(last)))) return true;
    }
    return false;
  });
}

/**
 * 되풀이로 보려면 뒤 글의 낱말 가운데 앞 글에도 나오는 것으로 센 낱말(repeatsHead)이 이 수 이상이고 뒤 글 낱말의 이 비율 이상이어야 한다.
 * 사용 리뷰가 들어온 발행본에서 되풀이를 뺀 15개 항목의 가장 낮은 값이 7개 가운데 2개였다(docs/base-summary-repeats.md 「확인」).
 */
const REPEAT_MIN_SHARED_WORDS = 2;
const REPEAT_MIN_SHARED_RATIO = 0.25;

/** 뒤 글 낱말의 첫 이 글자가 앞 글 어딘가에 있으면 앞 글에도 나오는 낱말로 친다. 조사·어미가 달라도(운영입니다·운영이라고) 같게 보려는 것이다. */
const WORD_STEM_LENGTH = 2;

/** 글자나 숫자 한 자. */
const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

/** 낱말 앞뒤에 붙은 문장 부호를 뗀다. 앞뒤에서 한 자씩 보므로 부호가 길게 이어져도 낱말 길이만큼만 본다. */
function trimMarks(word: string): string {
  const characters = [...word];
  let start = 0;
  let end = characters.length;
  while (start < end && !LETTER_OR_NUMBER.test(characters[start])) start += 1;
  while (end > start && !LETTER_OR_NUMBER.test(characters[end - 1])) end -= 1;
  return characters.slice(start, end).join('');
}

/** 지시가 바꿔 쓴 문장마다 넣게 한 틀 낱말(「작성자는 …라고 적었다」). 앞 글에서 지우고 센다. 뒤 글의 「작성해」 같은 낱말과 겹친 것으로 세지 않으려는 것이다. */
const FRAME_WORD = /작성자/g;

/**
 * 뒤 글이 앞 글의 내용을 되풀이하는가. 뒤 글의 낱말(두 글자 이상) 가운데 첫 두 글자가 앞 글 어딘가에 나오는 낱말을 센다.
 * 앞 글의 다른 낱말 가운데에 있어도(「업데이트」의 「데이」) 세고, 뒤 글에 같은 낱말이 두 번 나오면 두 번 센다.
 * 바꿔 쓴 문장 뒤에 다른 내용의 원문 문장이 온 항목은 겹치는 낱말이 적어 여기서 걸러진다.
 */
function repeatsHead(head: string, tail: string): boolean {
  const headText = collapseSpaces(head).replace(FRAME_WORD, ' ');
  const words = collapseSpaces(tail).split(' ').map(trimMarks).filter((word) => word.length >= WORD_STEM_LENGTH);
  const shared = words.filter((word) => headText.includes(word.slice(0, WORD_STEM_LENGTH))).length;
  return shared >= REPEAT_MIN_SHARED_WORDS && shared >= words.length * REPEAT_MIN_SHARED_RATIO;
}

/**
 * 줄 첫머리의 목록 기호: 「-」「•」「*」「·」「ㆍ」「■」「▶」「○」「※」 같은 기호, 「1.」「1)」「(1)」, 동그라미 숫자. 뒤에 공백이 없어도 된다.
 * 「2.1%」처럼 숫자가 바로 이어지면 기호가 아니다.
 */
const LIST_MARKER = /^(?:[-–—•*·ㆍ▪▫■□◦‣▶▷►▸○●◎◆◇※☞→✓✔√★☆]\s*|\(\d{1,2}\)\s*|\d{1,2}[.)](?!\d)\s*|[①-⑳]\s*)/u;

/**
 * 인용 글에서 문장을 맺은 자리 바로 뒤: 「.」「!」「?」나 맺는 꼴 「다」(닫는 따옴표가 붙어도) 다음의 공백.
 * 닫는 괄호가 붙은 곳은 들지 않는다. 괄호 안의 맺음이라 바깥 문장은 이어질 수 있다. 문장 가운데 괄호 안의 날짜·약어
 * (「우간다 (2023. 03. ~ 2023. 08.) 현지 …」「(Acme Inc.)」)를 문장 끝으로 보면, 괄호만 빼고 한 문장을 옮긴 글을 가운데서 자른다.
 */
const QUOTE_SENTENCE_END = /(?:[.!?]|(다))[”"'’」』]*\s+/gu;

/**
 * 다음 줄 이어 보기에서 문장 끝으로 치는 글자: 「.」「!」「?」, 「다」「요」「죠」, 「함」「음」「됨」「임」. 뒤에 닫는 따옴표·괄호가 붙어도 된다.
 * 자르는 자리의 맺는 꼴(closesSentence)보다 넓게 잡는다. 문장 끝인지 모를 때 이어 보지 않아야, 인용 상자에 없는 글을 빼는 일이 준다
 * (「…중요하다」로 맺은 줄 뒤의 다른 문장, 다음 줄의 둘째 문장).
 */
const LOOSE_END_CHARACTER = /^[.!?다요죠함음됨임]$/u;
/** 맺는 꼴로 보는 글자(LOOSE_END_CHARACTER의 「다」「요」「죠」「함」「음」「됨」「임」). */
const CLOSING_LETTER = /^[다요죠함음됨임]$/u;
/** 한글 음절 한 자. 이 글자 바로 뒤의 「.」「!」「?」에 공백 없이 글이 붙어 있으면 다음 줄의 첫 문장이 그 부호에서 끝난 것으로 본다. */
const SYLLABLE = /^[가-힣]$/u;
const STOP_MARK = /^[.!?]$/u;
const CLOSING_QUOTE = /^[”"'’」』)\]]$/u;
const LETTER = /^\p{L}$/u;
/** 문장 끝 뒤에 붙어도 되는 꼬리 한 자: 글자·숫자·공백·이음 부호(「,」「;」「:」)가 아닌 것(닫는 따옴표·괄호도 든다)과 위첨자 숫자(각주 「¹」). */
const DECORATION_CHARACTER = /^(?:[^\p{L}\p{N}\s,;:]|[⁰¹²³⁴-⁹])$/u;
const ASCII_DIGIT = /^[0-9]$/u;

/**
 * 낱말의 글자마다, 그 글자부터 낱말 끝까지가 꼬리로만 이루어졌는지. 꼬리는 DECORATION_CHARACTER 한 자나 각주 표시(「[1]」, 숫자 1~3자)를
 * 이은 것이다. 뒤에서부터 한 번 훑는다.
 */
function decoratedFrom(characters: readonly string[]): boolean[] {
  const decorated = new Array<boolean>(characters.length + 1).fill(false);
  decorated[characters.length] = true;
  for (let at = characters.length - 1; at >= 0; at -= 1) {
    if (DECORATION_CHARACTER.test(characters[at]) && decorated[at + 1]) decorated[at] = true;
    else if (characters[at] === '[') {
      decorated[at] = [1, 2, 3].some((digits) => {
        const close = at + 1 + digits;
        return characters.slice(at + 1, close).every((character) => ASCII_DIGIT.test(character)) && characters[close] === ']' && decorated[close + 1];
      });
    }
  }
  return decorated;
}

/**
 * 다음 줄의 첫 문장 끝 자리. 그런 곳이 없으면 -1. 줄의 앞에서부터 처음 나오는 아래 꼴이다.
 * - 문장 끝 글자(LOOSE_END_CHARACTER)로 끝나는 낱말: 그 낱말의 끝. 그 글자 뒤에 닫는 따옴표·괄호, 각주 표시(「[1]」「¹」, 맺는 꼴 글자
 *   바로 뒤의 「1」「1)」)나 이모지 같은 기호가 붙어도 그 글자로 끝나는 낱말이다(쉼표 같은 이음 부호는 아니다).
 * - 한글 바로 뒤의 「.」「!」「?」 뒤에 공백 없이 글이 붙은 곳(「…정리했습니다.이후」「…줄였습니다.1」「…단축 완료.이후」): 그 부호 바로 뒤.
 *   닫는 따옴표·괄호 뒤에 글자가 오는 꼴(「…했다.”라고」)은 문장 가운데로 본다. 부호 뒤가 꼬리뿐이면(「…완료.)」) 위의 낱말 끝이다.
 * 낱말 안은 앞에서부터 보고 처음 걸린 자리에서 멈춘다. 그 글자 뒤가 꼬리뿐인지는 decoratedFrom이 낱말 끝에서부터 한 번 훑어 둔다
 * (정규식 하나로 찾으면 기호가 길게 이어진 줄에서 줄 길이의 제곱만큼 걸린다).
 */
function sentenceStopIn(line: string): number {
  for (const word of line.matchAll(/\S+/gu)) {
    const characters = [...word[0]];
    const decorated = decoratedFrom(characters);
    let offset = word.index;
    for (let at = 0; at < characters.length; at += 1) {
      if (LOOSE_END_CHARACTER.test(characters[at]) && decorated[at + 1]) return word.index + word[0].length;
      if (CLOSING_LETTER.test(characters[at]) && footnoteNumberEnds(characters, at + 1, decorated)) return word.index + word[0].length;
      if (SYLLABLE.test(characters[at]) && STOP_MARK.test(characters[at + 1] ?? '') && !decorated[at + 2]
        && !quoteContinues(characters, at + 2)) {
        return offset + characters[at].length + 1;
      }
      offset += characters[at].length;
    }
  }
  return -1;
}

/** 그 자리부터 숫자 1~3자가 오고 그 뒤로 낱말 끝까지 꼬리만 있는가(「…줄였습니다1」「…줄였습니다1)」의 각주 숫자. 「)」도 꼬리다). */
function footnoteNumberEnds(characters: readonly string[], from: number, decorated: readonly boolean[]): boolean {
  let at = from;
  while (at < characters.length && at - from < 3 && ASCII_DIGIT.test(characters[at])) at += 1;
  if (at === from) return false;
  return decorated[at];
}

/** 그 자리부터 닫는 따옴표·괄호가 이어지다 글자가 오는가(「…했다.”라고」의 「”라」). */
function quoteContinues(characters: readonly string[], from: number): boolean {
  let at = from;
  while (at < characters.length && CLOSING_QUOTE.test(characters[at])) at += 1;
  return at > from && at < characters.length && LETTER.test(characters[at]);
}

/** 꼬리로 한 자씩 떼지 않는 글자: 글자와 이음 부호(「…맡았다,」는 문장 가운데다). 한글 자모(「ㅎㅎ」)는 글자여도 뗀다. */
const KEEPS_TAIL = /^[\p{L},;:]$/u;
const JAMO = /^[ㄱ-ㅎㅏ-ㅣ]$/u;
/** 이모티콘(「:)」「;)」「:-)」「:D」「:P」「XD」)의 눈·코·입. 쌍점·글자가 들어 한 자씩은 떼지 못한다. */
const EMOTICON_EYES = /^[:;]$/u;
const EMOTICON_NOSE = /^[-']$/u;
const EMOTICON_MOUTH = /^[)(DPp]$/u;

/** 글자들의 end 자리에서 끝나는 이모티콘의 길이. 없으면 0. */
function emoticonLengthBefore(characters: readonly string[], end: number): number {
  const [third, second, first] = [characters[end - 3] ?? '', characters[end - 2] ?? '', characters[end - 1] ?? ''];
  if (second === 'X' && first === 'D') return 2;
  if (!EMOTICON_MOUTH.test(first)) return 0;
  if (EMOTICON_EYES.test(second)) return 2;
  return EMOTICON_NOSE.test(second) && EMOTICON_EYES.test(third) ? 3 : 0;
}

/** 닫는 「)」「]」마다 그 괄호 묶음을 여는 자리: 사이에 같은 꼴 괄호가 없는 가장 가까운 「(」「[」. 그런 곳이 없으면 -1. */
function groupOpeners(characters: readonly string[]): number[] {
  const openers = new Array<number>(characters.length).fill(-1);
  let parenthesis = -1;
  let bracket = -1;
  characters.forEach((character, at) => {
    if (character === ')' && characters[parenthesis] === '(') openers[at] = parenthesis;
    if (character === ']' && characters[bracket] === '[') openers[at] = bracket;
    if (character === '(' || character === ')') parenthesis = at;
    if (character === '[' || character === ']') bracket = at;
  });
  return openers;
}

/** 숫자 사이의 「.」인가(「2024.03」「1.5」). 문장 끝이 아니다. */
const isDecimalPoint = (characters: readonly string[], at: number): boolean => characters[at] === '.'
  && ASCII_DIGIT.test(characters[at - 1] ?? '') && ASCII_DIGIT.test(characters[at + 1] ?? '');

/**
 * 인용 상자의 글이 문장을 맺었는가: 문장 끝 글자(LOOSE_END_CHARACTER)로 끝나는가(뒤에 닫는 따옴표·괄호가 붙어도). 글 끝의 꼬리를 떼고도 본다.
 * 꼬리는 글자와 이음 부호가 아닌 글자(공백, 「🚀」「[1]」「- 2024.03」 같은 기호·숫자), 괄호 묶음(「(2024)」「[팀 프로젝트]」), 이모티콘
 * (「:)」「XD」), 한글 자모(「ㅎㅎ」)를 이은 것이다. 꼬리를 끝에서부터 하나씩 떼는 사이 어느 자리에서든 문장 끝 글자로 끝나면 맺은 것으로
 * 본다(「…정리 완료. [1]」은 「완료.」에서, 「…맡았습니다:) 🚀」은 「맡았습니다」에서, 「…대응 (… 30분 → 5분.)」은 떼기 전 글에서).
 * 숫자 사이의 「.」(「…0.12」의 「0.」)는 문장 끝이 아니다. 떼는 길이 여럿이라 닿는 자리를 끝에서부터 한 번 훑어 표에 적는다
 * (정규식으로 자리마다 보면 기호가 길게 이어진 글에서 길이의 제곱만큼 걸린다).
 */
function endsBeforeTail(text: string): boolean {
  const characters = [...text];
  const openers = groupOpeners(characters);
  /** 그 자리 앞의 닫는 따옴표·괄호를 건너뛴 자리. */
  const beforeClosers = [0];
  for (let end = 1; end <= characters.length; end += 1) {
    beforeClosers.push(CLOSING_QUOTE.test(characters[end - 1]) ? beforeClosers[end - 1] : end);
  }
  const reached = new Array<boolean>(characters.length + 1).fill(false);
  reached[characters.length] = true;
  for (let end = characters.length; end > 0; end -= 1) {
    if (!reached[end]) continue;
    const last = beforeClosers[end] - 1;
    if (last >= 0 && LOOSE_END_CHARACTER.test(characters[last]) && !isDecimalPoint(characters, last)) return true;
    if (!KEEPS_TAIL.test(characters[end - 1]) || JAMO.test(characters[end - 1])) reached[end - 1] = true;
    if (openers[end - 1] !== -1) reached[openers[end - 1]] = true;
    const emoticon = emoticonLengthBefore(characters, end);
    if (emoticon > 0) reached[end - emoticon] = true;
  }
  return false;
}

/** 앞 줄 문장의 나머지가 아니라 새 줄로 보이는 첫머리: 글자·숫자가 아닌 부호, 한글 자모(「ㅇ」「ㅁ」 등 기호로 쓴다), 「가.」「a)」 같은 항목 번호, 「o 」. */
const NEW_LINE_START = /^(?:[^\p{L}\p{N}]|[ㄱ-ㆎ]|[가-힣A-Za-z][.)](?:\s|$)|o\s)/u;

/** 줄 첫머리의 「가.」「A.」 같은 글자 항목 번호. 「.」 뒤라 그 다음이 문장 첫머리로 잡히므로 이어진 글을 볼 때 목록 기호처럼 뗀다. */
const LETTER_ITEM_NUMBER = /^[가-힣A-Za-z]\.\s+/u;

/** 쪽 번호처럼 숫자만 있는 줄(「3」「- 3 -」「[3]」「3 / 10」). PDF에서 뽑은 쪽 글의 처음이나 끝에 붙어 쪽을 넘는 문장을 끊는다. */
const PAGE_NUMBER_LINE = /^[-–—([]?\s*\d{1,4}(?:\s*\/\s*\d{1,4})?\s*[-–—)\]]?$/u;

/**
 * 글을 줄마다 나눠 공백을 줄이고 줄 첫머리의 목록 기호·글자 항목 번호를 뗀 줄들. 빈 줄, 목록 기호만 있던 줄(「(3)」「3.」), 숫자만 있는
 * 줄은 뺀다. 구분선(「———」「* * *」)이나 「· 3 ·」 같은 줄은 남는다.
 */
const unmarkedLines = (text: string): string[] => text.split('\n')
  .map((line) => collapseSpaces(line).replace(LIST_MARKER, '').replace(LETTER_ITEM_NUMBER, ''))
  .filter((line) => line !== '' && !PAGE_NUMBER_LINE.test(line));

/**
 * 이어진 글 검사(continuesAcross)에 더 쓰는 근거의 글: 인용한 근거마다 unmarkedLines를 이은 글과, 인용한 근거가 PDF의 쪽이면 그 PDF의
 * 쪽들을 근거 목록의 차례(쪽 번호 차례, buildSummarySources)대로 같은 식으로 이은 글. 앞 쪽을 인용하지 않았어도 쪽을 넘는 문장을 본다.
 */
function unmarkedSourceTexts(citedSources: readonly AiSource[], sources: readonly AiSource[]): string[] {
  const unmarked = (group: readonly AiSource[]): string => group.flatMap((source) => unmarkedLines(source.text)).join(' ');
  const pdfIds = new Set(citedSources.filter((source) => source.location.pdfPage !== null).map((source) => source.location.publishedItemId));
  return [...citedSources.map((source) => unmarked([source])), ...[...pdfIds].map((id) => unmarked(
    sources.filter((source) => source.location.publishedItemId === id && source.location.pdfPage !== null)))];
}

/** 인용한 줄 바로 다음 줄(줄바꿈 하나 뒤의 줄). */
const NEXT_LINE = /^\r?\n([^\n]*)/;

/**
 * 인용 상자의 글이 문장 가운데서 끝났을 때 그 문장의 나머지: 근거 글에서 인용한 줄 바로 다음 줄의 첫 문장 끝까지(문장 끝이 없으면 그 줄 전체).
 * 인용 상자의 글이 문장을 맺었거나(endsBeforeTail, 끝의 꼬리를 떼고 보아도), 다음 줄이 없거나 비었거나 목록 기호·부호 등 새 줄의
 * 첫머리로 시작하면 빈 글이다.
 * 다음 줄 하나만 본다. 근거 글은 줄마다 나뉘어 모델에 가므로 인용은 줄 단위다. PDF에서 줄이 바뀐 문장은 모델이 첫 줄만 인용하고
 * 문장은 다음 줄의 끝까지 옮길 때가 있다.
 */
function sentenceRest(citation: ItemCitation, source: AiSource | undefined): string {
  if (source === undefined) return '';
  const start = citation.location.charStart - source.location.charStart;
  const end = citation.location.charEnd - source.location.charStart;
  if (source.text.slice(start, end) !== citation.quote) return '';
  const quote = collapseSpaces(citation.quote);
  if (endsBeforeTail(quote)) return '';
  const line = collapseSpaces(NEXT_LINE.exec(source.text.slice(end))?.[1] ?? '');
  if (line === '' || LIST_MARKER.test(line) || NEW_LINE_START.test(line)) return '';
  const stop = sentenceStopIn(line);
  return stop === -1 ? line : line.slice(0, stop);
}

/** 목록 기호를 뗀 인용 글들을 공백 하나로 이은 글. 두 쪽에 걸친 문장의 두 줄을 다 인용했으면 쪽 사이에 다른 줄이 있어도 여기서 이어진다. */
const joinQuotes = (quotes: readonly QuoteText[]): string => quotes.map((quote) => quote.withoutMarkers).join(' ');

/** 근거 위치의 차례: 발행 항목, PDF 쪽, 칸, 글 위치. 모델이 뒤 쪽을 먼저 인용했거나 두 인용 사이에 다른 인용을 끼워도 쪽 차례로 이어 보려는 것이다. */
function compareLocations(a: SourceLocation, b: SourceLocation): number {
  const order = (x: string | number, y: string | number): number => (x < y ? -1 : x > y ? 1 : 0);
  return order(a.publishedItemId, b.publishedItemId) || order(a.pdfPage ?? -1, b.pdfPage ?? -1) || order(a.fieldPath, b.fieldPath)
    || order(a.charStart, b.charStart);
}

/**
 * 인용 상자의 글 하나: 줄을 공백 하나로 이은 글, 그 글에서 문장이 시작하는 자리들, 줄마다 목록 기호를 떼고 이은 글,
 * 그 글 뒤에 문장의 나머지(sentenceRest)를 이은 글(visible). visible을 인용 상자에 보이는 글로 친다.
 */
interface QuoteText {
  text: string;
  sentenceStarts: ReadonlySet<number>;
  withoutMarkers: string;
  visible: string;
}

/**
 * 인용 상자의 글(citation.quote)과 그 문장의 나머지를 QuoteText로 바꾼다. 문장이 시작하는 자리는 글의 처음, 줄의 처음(목록 기호 앞과 뒤),
 * 문장을 맺은 자리 뒤다. 한 줄 안의 문장 가운데(「우간다에서 」 뒤, PDF에서 「넘는/다」로 끊긴 줄의 「다 」 뒤 등)와 문장의 나머지는 들지 않는다.
 * 줄의 처음은 PDF에서 문장 가운데서 줄이 바뀐 곳이어도 든다. 줄만 보고는 가를 수 없어서다(조사를 빼고 옮긴 꼴은 continuesAcross가 거른다).
 */
function toQuoteText(quote: string, rest: string): QuoteText {
  const lines = quote.split('\n').map(collapseSpaces).filter((line) => line !== '');
  const sentenceStarts = new Set<number>();
  let text = '';
  for (const line of lines) {
    if (text !== '') text += ' ';
    sentenceStarts.add(text.length);
    sentenceStarts.add(text.length + (LIST_MARKER.exec(line)?.[0].length ?? 0));
    text += line;
  }
  for (const match of text.matchAll(QUOTE_SENTENCE_END)) {
    if (match[1] !== undefined && !closesSentence(text[match.index - 1])) continue;
    sentenceStarts.add(match.index + match[0].length);
  }
  const visible = text !== '' && rest !== '' ? `${text} ${rest}` : text;
  return { text, sentenceStarts, withoutMarkers: lines.map((line) => line.replace(LIST_MARKER, '')).join(' '), visible };
}

/**
 * 뒤 글이 인용 상자 글의 문장 첫머리부터 옮긴 것인가. 뒤 글의 첫 REPEAT_MIN_LENGTH자가 어느 인용 글의 문장 시작 자리에 있으면 참이다.
 * 첫머리는 인용 상자의 글 안에 있어야 하고(문장의 나머지에서 시작하면 거짓), 그 뒤는 문장의 나머지로 이어져도 된다.
 */
function startsAtSentence(tail: string, quotes: readonly QuoteText[]): boolean {
  const opening = collapseSpaces(tail).slice(0, REPEAT_MIN_LENGTH);
  return quotes.some(({ visible, sentenceStarts }) => {
    for (let at = visible.indexOf(opening); at !== -1; at = visible.indexOf(opening, at + 1)) {
      if (sentenceStarts.has(at)) return true;
    }
    return false;
  });
}

/**
 * 앞 글의 마지막 낱말 뒤에 근거의 글에서는 글자나 숫자가 바로 붙어 있는가(원문 「우간다에 갔습니다」의 「우간다」).
 * 그러면 그 「다」는 문장 끝이 아니라 낱말의 일부다. 모델이 원문의 두 문장을 조사를 빼고 한 문장으로 합쳐 옮기면
 * (「…우간다에 갔습니다. 현지 교사 …」 → 「…우간다 현지 교사 …」) 뒤 글이 원문 문장의 첫머리에서 시작하고 원문에서 그 낱말
 * 바로 뒤로 이어지지도 않아 startsAtSentence·continuesAcross로는 걸러지지 않는다. 그 낱말이 근거의 글에 여러 번 나오면
 * 하나라도 뒤에 글자나 숫자가 붙어 있으면 참이다. 뒤 글자는 코드 포인트 하나로 읽는다(「𠮷」처럼 코드 단위 둘인 글자도 한 글자다).
 */
function endsInsideWord(head: string, sourceTexts: readonly string[]): boolean {
  const lastWord = lastWordOf(head);
  return sourceTexts.some((text) => {
    for (let at = text.indexOf(lastWord); at !== -1; at = text.indexOf(lastWord, at + 1)) {
      const next = text.codePointAt(at + lastWord.length);
      if (next !== undefined && LETTER_OR_NUMBER.test(String.fromCodePoint(next))) return true;
    }
    return false;
  });
}

/**
 * 항목 글이 「바꿔 쓴 문장 + 그 항목의 인용 상자에 보이는 원문을 문장 첫머리부터 글자 그대로 옮긴 부분」이면 바꿔 쓴 문장만 남긴 항목을,
 * 아니면 받은 항목 그대로 돌려준다.
 * - 인용이 붙은 항목(CITED)만 본다. 글 전체가 원문을 옮긴 것이면 바꾸지 않는다. 떼면 요약 문장이 남지 않기 때문이다.
 * - 문장이 끝난 자리마다 앞에서부터 보고, 아래를 모두 채우는 첫 자리에서 자른다. 어느 자리도 채우지 않으면 바꾸지 않는다.
 *   그래서 앞 자리가 걸러지면 더 뒤 자리에서 자를 수 있다.
 * - 문장이 끝난 자리가 아니면 자르지 않는다. 한 문장의 끝부분만 원문과 같은 항목은 떼면 문장이 끊긴다.
 * - 뒤 글은 그 항목이 인용한 근거의 글(사본 필드 하나 전체)에 있고, 인용 상자의 글(citation.quote)에도 있어야 한다. 그래서 뺀 글은
 *   화면의 인용 상자에 남는다. 다만 인용 상자의 글이 문장 가운데서 끝나면 그 문장의 나머지(다음 줄의 첫 문장 끝까지, sentenceRest)도
 *   인용 상자의 글로 친다. 그 나머지는 화면에 남지 않는다. 앞 글도 원문을 옮긴 것이면(글 전체가 원문) 바꾸지 않는다.
 * - 뒤 글이 인용 상자 글의 문장 첫머리에서 시작하지 않으면 그 자리에서 자르지 않는다. 문장 가운데부터 같은 글은 그 문장을 옮기다 조금
 *   고친 것이다(「우간다에서 교육 …」 → 「우간다 교육 …」, PDF 줄바꿈으로 끊긴 「넘는/다」).
 * - 옮긴 글이 그 자리를 넘어 이어져 있으면 자르지 않는다(continuesAcross). 근거의 글, 줄 첫머리 기호를 떼고 목록 기호만 있던 줄과
 *   숫자만 있는 줄을 뺀 근거의 글과 PDF 쪽들을 이은 글(unmarkedSourceTexts), 목록 기호를 뗀 인용 글들을 인용 차례와 근거 차례로 이은 글에서 보고, 문장 끝 부호가 있고 없음은 따지지 않는다.
 *   되풀이는 바꿔 쓴 문장 뒤에서 새로 시작하는 옮긴 글이다.
 * - 앞 글의 마지막 낱말 뒤에 근거의 글에서는 글자나 숫자가 붙어 있으면 자르지 않는다(endsInsideWord). 그 「다」는 낱말의 일부다.
 * - 뒤 글이 앞 글의 내용을 되풀이하지 않으면 자르지 않는다. 원문과 같아도 앞에 없는 내용이면 요약의 일부다.
 */
export function dropCopiedSourceText(item: GatedItem, sources: readonly AiSource[]): GatedItem {
  if (item.kind !== 'CITED') return item;
  const citedIds = new Set(item.citations.map((citation) => citation.sourceId));
  const citedSources = sources.filter((source) => citedIds.has(source.sourceId));
  const sourceTexts = citedSources.map((source) => collapseSpaces(source.text));
  const quoted = item.citations
    .map((citation) => ({ location: citation.location, quote: toQuoteText(citation.quote,
      sentenceRest(citation, citedSources.find((source) => source.sourceId === citation.sourceId))) }))
    .filter(({ quote }) => quote.text !== '');
  const quotes = quoted.map(({ quote }) => quote);
  const inSourceOrder = [...quoted].sort((a, b) => compareLocations(a.location, b.location)).map(({ quote }) => quote);
  if (sourceTexts.length === 0 || quotes.length === 0 || isCopiedFromSources(item.text, sourceTexts)) return item;
  const quoteTexts = quotes.map((quote) => quote.text);
  const visibleTexts = quotes.map((quote) => quote.visible);
  const joinTexts = [...sourceTexts, ...unmarkedSourceTexts(citedSources, sources), joinQuotes(quotes), joinQuotes(inSourceOrder)]
    .map(withoutStops);
  for (const match of item.text.matchAll(SENTENCE_END)) {
    if (!closesSentence(item.text[match.index - 1])) continue;
    const cut = match.index + match[0].length;
    const head = item.text.slice(0, cut);
    const tail = item.text.slice(cut);
    if (collapseSpaces(head).length < REPEAT_MIN_LENGTH) continue;
    if (!isCopiedFromSources(tail, sourceTexts)) continue;
    if (isCopiedFromSources(head, sourceTexts)) return item;
    // 인용 상자의 글로 한 번, 문장의 나머지까지 이은 글로 한 번 본다. 이은 글로만 보면 더 긴 조각을 먼저 떼어 남는 조각이 짧아질 수 있다.
    if (!isCopiedFromSources(tail, quoteTexts) && !isCopiedFromSources(tail, visibleTexts)) continue;
    if (!startsAtSentence(tail, quotes)) continue;
    if (continuesAcross(head, tail, joinTexts)) continue;
    if (endsInsideWord(head, sourceTexts)) continue;
    if (!repeatsHead(head, tail)) continue;
    return { ...item, text: head.trimEnd() };
  }
  return item;
}
