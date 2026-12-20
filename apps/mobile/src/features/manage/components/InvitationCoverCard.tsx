import { Image, StyleSheet, Text, View } from 'react-native';

import leaves from '../../../../../../public/images/wedding-concepts/garden-eucalyptus.webp';
import knot from '../../../../../../public/images/wedding-concepts/hanji-knot.webp';
import wax from '../../../../../../public/images/wedding-concepts/rose-seal.webp';
import { getPhotoAspectRatio, resolvePhotoCrop, type PhotoDesign } from '../../../lib/weddingPhoto';
import type { InvitationSendCover } from '../hooks/useInvitationSendCover';
import { PhotoFrame } from './steps/PhotoFrame';

type Props = {
  design: PhotoDesign;
  width: number;
  cover?: InvitationSendCover | null;
  name?: string;
  dateLabel?: string;
};

const papers = {
  simple: ['#fdfaf5', '#423629'], hanji: ['#fcf6e9', '#372010'], swiss: ['#ffffff', '#101e36'],
  magazine: ['#161616', '#ffffff'], garden: ['#f3f6ee', '#264b35'], postcard: ['#fae8e0', '#562f25'],
} as const;

// A scaled cover, not an entire page. Match WeddingCover's order and PhotoFrame's crop rules.
// The surrounding action sheet exposes the text and controls at the user's preferred font size.
export function InvitationCoverCard({ design, width, cover, name, dateLabel }: Props) {
  const scale = width / 200;
  const [paper, ink] = papers[design];
  const hanji = design === 'hanji';
  const swiss = design === 'swiss';
  const magazine = design === 'magazine';
  const garden = design === 'garden';
  const postcard = design === 'postcard';
  const crop = cover && resolvePhotoCrop(cover.form.photoLayout?.cover, design, cover.fallback);
  const aspect = crop && getPhotoAspectRatio(crop);
  const position = !cover || aspect ? 'below' : !cover.textPosition || cover.textPosition === 'theme'
    ? magazine ? 'bottom' : 'below' : cover.textPosition;
  const below = position === 'below';
  const separator = magazine ? ' & ' : swiss ? ' / ' : garden ? ' 그리고 ' : ' · ';
  const names = [cover?.form.groom?.name, cover?.form.bride?.name].filter(Boolean).join(separator) ||
    cover?.caption || name || '결혼식에 초대합니다';
  const title = { color: ink, fontFamily: swiss ? 'sans-serif' : 'serif',
    fontSize: scale * (swiss || hanji ? 18 : 15), lineHeight: scale * 23 };
  const detail = { color: ink, fontSize: 10 * scale, lineHeight: 15 * scale };
  const details = (
    <View style={{ width: '88%', gap: scale * 2, alignItems: swiss ? 'flex-start' : 'center' }}>
      {below && <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit
        style={[title, { fontWeight: swiss || hanji ? '700' : '500' }]}>{names}</Text>}
      {!!dateLabel && <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={detail}>{dateLabel}</Text>}
      {!!cover?.form.venue && <Text allowFontScaling={false} numberOfLines={1} style={detail}>{cover.form.venue}</Text>}
    </View>
  );
  const maxWidth = garden || postcard ? 158 : magazine ? below ? 128 : 180 : 188;
  const frameWidth = scale * (aspect ? Math.min(maxWidth, 158 * aspect) : maxWidth);
  return (
    <View testID={'design-cover-' + design} pointerEvents="none" accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants" style={[styles.canvas, {
        width, height: width * (cover || width <= 62 ? 1.55 : 1.12), backgroundColor: paper, gap: 9 * scale,
        borderColor: hanji ? '#ba9c65' : magazine ? '#161616' : '#dfdacf',
      }]}>
      {hanji && <>
        <View style={[styles.keyline, { width: '94%', height: '96%' }]} />
        <View style={[styles.seal, { padding: scale * 3, borderRadius: scale * 4 }]}>
          <Text allowFontScaling={false} style={[styles.redInk, { fontSize: 10 * scale }]}>婚 姻</Text>
          <Text allowFontScaling={false} style={[styles.redInk, { fontSize: 12 * scale }]}>혼 인</Text>
        </View>
      </>}
      {postcard && <Text allowFontScaling={false} style={[styles.script, { fontSize: scale * 19 }]}>
        {'We’re Getting\nMarried'}
      </Text>}
      {magazine && (!cover || aspect || position === 'top') ?
        <Text allowFontScaling={false} style={[styles.masthead, { fontSize: scale * 21 }]}>THE WEDDING</Text> : null}
      {swiss && <View style={styles.rule} />}
      {swiss && below && details}
      {cover && crop && <View style={[
        postcard && !aspect && { padding: scale * 5, backgroundColor: '#fffaf1' },
        magazine && { filter: [{ grayscale: 1 }] },
      ]}>
        <View style={{ width: frameWidth }}>
          <PhotoFrame thumbnail uri={cover.uri} alt="" design={design} crop={crop}
            cover={{ form: cover.form, textPosition: cover.textPosition }} />
        </View>
        {postcard && !aspect && <View style={[styles.postmark, { width: scale * 38, borderRadius: scale * 19 }]}>
          <Text allowFontScaling={false} style={[styles.postmarkText, { fontSize: scale * 7 }]}>WITH LOVE</Text>
        </View>}
      </View>}
      {(!swiss || !below) && (!magazine || below) && details}
      {swiss && <View style={[styles.summary, { paddingVertical: 8 * scale }]}>
        <Text allowFontScaling={false} style={[detail, { fontWeight: '700' }]}>예식 요약</Text>
        <Text allowFontScaling={false} numberOfLines={1} style={detail}>
          {[dateLabel, cover?.form.venue].filter(Boolean).join('   /   ')}
        </Text>
      </View>}
      {hanji && <Image alt="" source={knot} style={{ width: scale * 27, height: scale * 44 }} resizeMode="contain" />}
      {garden && <Image alt="" source={leaves} style={styles.leaves} resizeMode="stretch" />}
      {postcard && <Image alt="" source={wax} style={{ width: scale * 31, height: scale * 24 }} resizeMode="contain" />}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 4, overflow: 'hidden' },
  keyline: { position: 'absolute', borderColor: '#b59a69', borderWidth: StyleSheet.hairlineWidth },
  seal: { backgroundColor: '#a43b24', alignItems: 'center', transform: [{ rotate: '-2deg' }] },
  redInk: { color: '#fffaf1', fontFamily: 'serif', fontWeight: '700', includeFontPadding: false },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#607287', width: '88%' },
  summary: { borderTopWidth: 1, borderTopColor: '#101e36', width: '88%', borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#afb8c6' },
  script: { color: '#943d39', fontFamily: 'serif', fontStyle: 'italic', textAlign: 'center', includeFontPadding: false },
  masthead: { color: '#ffffff', fontFamily: 'serif', fontWeight: '700' },
  leaves: { position: 'absolute', top: 0, width: '105%', height: '29%' },
  postmark: { position: 'absolute', top: '-5%', right: '-4%', aspectRatio: 1, borderColor: '#835843',
    borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '15deg' }] },
  postmarkText: { color: '#744432', fontWeight: '700' },
});
