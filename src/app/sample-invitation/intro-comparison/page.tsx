import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { SAMPLE_INVITATION_PATH, SAMPLE_WEDDING_COVER, sampleWeddingPage } from '@/config/homeWeddingSample';
import { getInvitationThemeLabel } from '@/lib/invitationThemes';
import { WEDDING_INTRO_DESIGNS, WEDDING_INTRO_VIDEOS, resolveWeddingOpening } from '@/lib/weddingIntroSettings';
import WeddingOpeningScene from '@/components/sections/WeddingIntro/WeddingOpeningScene';
import opening from '@/components/sections/WeddingIntro/WeddingIntroOverlay.module.css';
import styles from './IntroComparison.module.css';

export const metadata: Metadata = {
  title: '청첩장 인트로 비교',
  description: '기본 연출과 영상 연출이 청첩장 표지로 이어지는 모습을 확인하세요.',
  robots: { index: false, follow: false },
};

export default function IntroComparisonPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>청첩장 인트로</h1>
        <p>첫 장면을 선택하면 예시 청첩장이 열립니다.</p>
      </header>
      <h2 className={styles.group}>영상 연출</h2>
      <div className={styles.list}>
        {WEDDING_INTRO_VIDEOS.map(({ id, label, poster, duration }) => (
          <Link key={id} className={styles.item} prefetch={false} data-video-preview={id}
            href={SAMPLE_INVITATION_PATH + '?theme=simple&intro=' + id}
            aria-label={label + ' 재생'}>
            <Image className={styles.poster} src={poster} width={720} height={1280} alt="" />
            <div className={styles.caption}>
              <div><h3>{label}</h3><p>무음 · {duration / 1000}초</p></div>
              <span aria-hidden="true">재생</span>
            </div>
          </Link>
        ))}
      </div>
      <h2 className={styles.group}>기본 연출</h2>
      <div className={styles.list}>
        {WEDDING_INTRO_DESIGNS.map(theme => {
          const choice = theme === 'hanji' ? 'type' : 'auto';
          const { kind, label, duration } = resolveWeddingOpening(theme, choice);
          const title = getInvitationThemeLabel(theme);
          return (
            <Link key={theme} className={styles.item} prefetch={false} data-intro-preview={theme}
              href={SAMPLE_INVITATION_PATH + '?theme=' + theme + '&intro=' + choice}
              aria-label={title + ' ' + label + ' 재생'}>
              <div className={opening.layer} data-still data-intro-design={theme} data-opening={kind} aria-hidden="true">
                <div className={opening.stage}>
                  <WeddingOpeningScene still page={sampleWeddingPage} theme={theme} kind={kind}
                    photo={kind === 'garden' || kind === 'magazine' ? SAMPLE_WEDDING_COVER : ''} />
                </div>
              </div>
              <div className={styles.caption}>
                <div><h3>{title}</h3><p>{label} · {duration / 1000}초</p></div>
                <span aria-hidden="true">재생</span>
              </div>
            </Link>
          );
        })}
      </div>
      <footer className={styles.footer}>
        <p>전통 한지는 새 청첩장에서 본문이 바로 열립니다. 여기서는 낙관 연출을 볼 수 있습니다.</p>
        <Link href={SAMPLE_INVITATION_PATH + '?theme=postcard&intro=envelope-tap'} prefetch={false}>
          봉투를 직접 눌러 열어 보기
        </Link>
      </footer>
    </main>
  );
}
