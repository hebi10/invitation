import Link from 'next/link';
import { SAMPLE_INVITATION_PATH } from '@/config/homeWeddingSample';
import AppFeatures from './_components/AppFeatures';
import ExperienceStartButton from './_components/ExperienceStartButton';
import HomeTryout from './_components/HomeTryout';
import styles from './page.module.css';

export default function Home() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>모바일 청첩장</Link>
        <nav className={styles.headerActions} aria-label="서비스 메뉴">
          <a href="#app-features">앱 기능</a>
          <Link href="/my-invitations">내 청첩장</Link>
        </nav>
      </header>
      <section className={styles.hero} aria-labelledby="service-title">
        <HomeTryout>
          <Link href={SAMPLE_INVITATION_PATH} target="_blank" rel="noopener noreferrer"
            aria-label="기본형 청첩장 샘플 보기 (새 창)" className={styles.previewOpen}>기본형 청첩장 샘플 보기</Link>
        </HomeTryout>
      </section>
      <AppFeatures />
      <section className={styles.workspace} aria-labelledby="workspace-title">
        <h2 id="workspace-title">웹 편집기도 둘러보세요</h2>
        <p>공용 샘플에서 인사말이나 사진을 바꾸고 저장해 보세요. 하객에게 보이는 결과와 관리자가 디자인을 설정하는 화면까지 확인할 수 있어요.</p>
        <ExperienceStartButton />
      </section>
      <footer className={styles.footer}>
        <span>모바일 청첩장</span>
        <nav className={styles.headerActions} aria-label="계정 및 운영">
          <Link href="/login">로그인</Link>
          <Link href="/admin">운영 관리</Link>
        </nav>
      </footer>
    </main>
  );
}
