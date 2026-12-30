import assert from 'node:assert/strict';

import {
  eventInvitationViewport,
  generateInvitationPreviewViewport,
  getEventInvitationMetadata,
  weddingInvitationViewport,
} from '../src/app/_components/EventInvitationLayout';
import { WEDDING_INVITATION_THEME_KEYS } from '../src/lib/invitationThemes';
import {
  DEFAULT_PUBLIC_SITE_URL,
  getPublicSiteUrl,
} from '../src/lib/invitationMetadata';
import { createInvitationPageFromSeed } from '../src/config/weddingPages';
import { shinMinjeKimHyunjiConfig } from '../src/config/pages/shin-minje-kim-hyunji';

assert.equal(eventInvitationViewport.colorScheme, undefined);
assert.deepEqual(weddingInvitationViewport, { ...eventInvitationViewport, colorScheme: 'only light' });
for (const theme of WEDDING_INVITATION_THEME_KEYS) {
  const viewport = await generateInvitationPreviewViewport({ params: Promise.resolve({ theme }) });
  assert.equal(viewport.colorScheme, 'only light', theme);
}
assert.equal(
  (await generateInvitationPreviewViewport({ params: Promise.resolve({ theme: 'birthday-minimal' }) })).colorScheme,
  undefined
);

const page = createInvitationPageFromSeed(shinMinjeKimHyunjiConfig);
page.metadata.images.favicon = '/images/favicon.ico';

const metadata = getEventInvitationMetadata(page);
const metadataBase = metadata.metadataBase?.toString() ?? '';
const icons = metadata.icons as {
  icon?: string;
  shortcut?: string;
  apple?: string;
};
const openGraph = metadata.openGraph as {
  images?: Array<{ url: string }>;
};
const socialImageUrl = openGraph.images?.[0]?.url ?? '';

assert.equal(DEFAULT_PUBLIC_SITE_URL, 'https://invite.msgnote.kr');
assert.equal(getPublicSiteUrl('https://preview.msgnote.kr/').toString(), 'https://preview.msgnote.kr/');
assert.equal(getPublicSiteUrl('javascript:alert(1)').toString(), 'https://invite.msgnote.kr/');

assert.equal(metadataBase, 'https://invite.msgnote.kr/');
assert.equal(icons.icon, '/favicon.ico');
assert.equal(icons.shortcut, '/favicon.ico');
assert.equal(icons.apple, '/favicon.ico');
assert.equal(
  new URL(socialImageUrl, metadataBase).toString(),
  'https://invite.msgnote.kr/images/sample-wedding-romantic.webp'
);

console.log('청첩장 운영 메타데이터 검증 통과');
