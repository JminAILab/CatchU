// 저장소 관리(#153·#665) 화면 모듈을 Node에서 불러온다. 실제 JSX를 TypeScript로 바꿔 읽고, 조립(repository-management.tsx)의
// react만 u7-hooks.mjs로 돌려 DOM 없이 상태·효과를 직접 돌린다. CSS와 내 자산 연결(assets-connected.tsx)은 빈 대역이다.
// 화면 표시 시험(u7-repository-views.mjs)과 조립 시험(repository-management-tabs.test.mjs)이 함께 쓴다.
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import ts from 'typescript';

const src = new URL('../src/', import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'react' && context.parentURL?.endsWith('/repository-management.tsx')) return { url: new URL('./u7-hooks.mjs', import.meta.url).href, shortCircuit: true };
    if (specifier === 'next/link' || specifier === 'next/navigation') return next(`${specifier}.js`, context);
    if (specifier.startsWith('@/') || (specifier.startsWith('.') && context.parentURL?.startsWith(src.href))) {
      const base = specifier.startsWith('@/') ? new URL(specifier.slice(2), src) : new URL(specifier, context.parentURL);
      for (const extension of ['', '.ts', '.tsx']) {
        const candidate = new URL(base.href + extension);
        if (existsSync(candidate)) return { url: candidate.href, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export default {};' };
    if (url.endsWith('/assets-connected.tsx')) return { format: 'module', shortCircuit: true, source: 'export const AssetsConnected = () => null;' };
    if (!url.startsWith(src.href) || !url.endsWith('.tsx')) return next(url, context);
    let source = readFileSync(new URL(url), 'utf8');
    // 순수 표시 함수는 제품 export를 늘리지 않고 시험에서 SSR에 연결한다.
    if (url.endsWith('/repository-management.tsx')) source += '\nexport { ConnectionStatus };';
    if (url.endsWith('/repository-management-preview.tsx')) source += '\nexport { repositoryApi, requestApi, catchApi };';
    return { format: 'module', shortCircuit: true, source: ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext },
    }).outputText };
  },
});
export const { AnalysisRequestDialogBody } = await import('../src/features/analysis-request/analysis-request-section.tsx');
export const { RepositoryRegistrationForm } = await import('../src/features/repository-management/repository-registration-form.tsx');
export const { RegisteredRepositoriesPanel, AddRepositoryPanel, ConnectionNoticeBox } = await import('../src/features/repository-management/repository-panels.tsx');
export const { RepositoryManagement, ConnectionStatus } = await import('../src/features/repository-management/repository-management.tsx');
export const { TabStrip } = await import('../src/components/tab-strip/tab-strip.tsx');
export const preview = await import('../src/features/repository-management/repository-management-preview.tsx');
hooks.deregister();

/** 렌더 결과의 요소를 모두 펼친다. 탭 줄의 `panels`(탭마다의 내용)도 따라간다. 하위 컴포넌트는 그리지 않고 props만 본다. */
export function elements(tree) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(elements);
  const panels = tree.props?.panels && typeof tree.props.panels === 'object' ? Object.values(tree.props.panels) : [];
  return [tree, ...elements(tree.props?.children), ...panels.flatMap(elements)];
}
