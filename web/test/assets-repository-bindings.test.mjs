import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withRepositoryNameRefresh } from '../src/features/assets/repository-management-bindings.ts';

// 내 자산 제품 페이지가 저장소 관리(D)에 넘기는 콜백 조립(#665). B 콜백 자체(필터·목록 다시 읽기)는 assets 시험이 맡는다.
test('저장소 관리 콜백: 모달 닫기·Catch 보기는 B 처리 뒤 저장소 이름을 다시 읽고, URL 등록 성공은 이름만 다시 읽는다', () => {
  const log = [];
  const bindings = withRepositoryNameRefresh({
    onOpen: () => log.push('open'), onClosed: () => log.push('closed'), onShowRepository: (id) => log.push(`show:${id}`),
  }, () => log.push('names'));
  bindings.onOpen(); assert.deepEqual(log.splice(0), ['open']);
  bindings.onClosed(); assert.deepEqual(log.splice(0), ['closed', 'names']);
  bindings.onShowRepository('r1'); assert.deepEqual(log.splice(0), ['show:r1', 'names']);
  bindings.onRepositoryRegistered('r2');
  assert.deepEqual(log.splice(0), ['names'], 'onClosed를 부르지 않아 걸러 보기·더 보기 목록·열린 상세가 그대로다');

  const forwarded = withRepositoryNameRefresh({ onOpen() {}, onClosed() {}, onShowRepository() {},
    onRepositoryRegistered: (id) => log.push(`registered:${id}`) }, () => log.push('names'));
  forwarded.onRepositoryRegistered('r3');
  assert.deepEqual(log, ['registered:r3', 'names']);
});
