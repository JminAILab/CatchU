import { createElement } from "react";

// DOM 구조 시험에서 Next 이미지의 프레임워크 전용 속성만 제외한다.
// 이미지 로딩·픽셀 선명도는 이 대역으로 검증하지 않는다.
export default function Image({ unoptimized, priority, ...props }) {
  void unoptimized;
  void priority;
  return createElement("img", props);
}
