import Image from "next/image";
import Link from "next/link";
import { AI_CONTACT } from "@/components/ai-consent/ai-consent-notice";
import { routes } from "@/lib/routes";

/**
 * 남색 푸터. 폭 700px 이하에서는 네 묶음이 2열이다.
 * 제공 중인 소개·문의·개인정보 처리방침 링크만 표시한다.
 */
export function SiteFooter() {
  return (
    <footer className="footer">
      <div className="shell">
        <div className="footer-grid">
          <div>
            <Image alt="CatchU" className="brand-image" height={177} src="/brand/catchu-logo-blue-light.png" unoptimized width={800} />
            <p className="brand-copy">
              GitHub의 작업 기록을,
              <br />
              내 경험을 설명하는 근거로.
            </p>
            <p className="copyright">© 2026 CatchU</p>
          </div>
          <div>
            <h3>CatchU</h3>
            <ul>
              <li>
                <a href="#top">서비스 소개</a>
              </li>
              <li>
                <a href="#evidence">Catch란?</a>
              </li>
            </ul>
          </div>
          <div>
            <h3>이용 도움</h3>
            <ul>
              <li>
                <a href={`mailto:${AI_CONTACT}`}>문의·피드백</a>
              </li>
            </ul>
          </div>
          <div>
            <h3>정책</h3>
            <ul>
              <li>
                <Link href={routes.privacy}>개인정보 처리방침</Link>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
