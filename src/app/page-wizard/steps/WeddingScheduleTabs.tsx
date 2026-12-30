import { useId, type ReactNode } from 'react';

import styles from '../PageWizardWorkspace.module.css';
import type { PreviewStep } from '../../wizard-preview/previewSections';

const tabs = [
  { id: 'primary', title: '기본 일정·지도', preview: 'venue' },
  { id: 'details', title: '본식·피로연', preview: 'schedule' },
  { id: 'parking', title: '주차·교통', preview: 'guide' },
  { id: 'wreath', title: '화환 안내', preview: 'wreath' },
] as const satisfies readonly { id: string; title: string; preview: PreviewStep }[];

export type WeddingScheduleTab = typeof tabs[number]['id'];

export default function WeddingScheduleTabs({ active, onChange, children }: {
  active: WeddingScheduleTab;
  onChange: (tab: WeddingScheduleTab) => void;
  children: ReactNode;
}) {
  const id = useId();
  const selected = tabs.find(tab => tab.id === active) ?? tabs[0];
  return (
    <div className={styles.scheduleTabs}>
      <div role="tablist" aria-label="일정과 장소 상세 설정" className={styles.scheduleBar}>
        {tabs.map((tab, index) => (
          <button key={tab.id} type="button" role="tab" id={id + '-' + tab.id}
            aria-selected={tab.id === active} aria-controls={id + '-panel'}
            tabIndex={tab.id === active ? 0 : -1} data-preview-step={tab.preview}
            onClick={() => onChange(tab.id)}
            onKeyDown={event => {
              const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
                : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
              if (next < 0) return;
              event.preventDefault();
              document.getElementById(id + '-' + tabs[next].id)?.focus();
              onChange(tabs[next].id);
            }}>
            {tab.title}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={id + '-panel'} aria-labelledby={id + '-' + active}
        className={styles.schedulePanel} data-preview-step={selected.preview}>
        {children}
      </div>
    </div>
  );
}
