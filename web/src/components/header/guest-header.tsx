"use client";

import Image from "next/image";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { routes } from "@/lib/routes";
import styles from "./header.module.css";

/**
 * 비로그인 일반 헤더(로그인·Google 로그인 뒤 돌아오는 화면·개인정보 처리방침). 로고(→ 소개 화면)만 둔다.
 * #55 10월 합의의 [Google로 시작하기] 단추는 뺐다(#680 2026-12-04 팀장 결정, #676 최종 시안): 로그인 화면에서 누르면 로그인 뒤 돌아갈 곳이 지워졌다.
 * 내 자산·공유 링크·프로필은 노출하지 않는다.
 */
export function GuestHeader() {
  const pathname = usePathname();
  // 소개는 시안 전용 헤더를 본문과 함께 그린다.
  if (pathname === routes.landing) return null;
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link href={routes.landing} className={styles.brand}>
          <Image src="/brand/catchu-logo-blue.png" alt="CatchU" width={800} height={177} className={styles.brandImage} unoptimized />
        </Link>
      </div>
    </header>
  );
}
