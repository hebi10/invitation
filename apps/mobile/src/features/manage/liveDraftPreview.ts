import { MAX_PREVIEW_PHOTOS, previewPageUrl } from '../../../../../src/contracts/mobileDraftPreview';
import { resolveWeddingGreeting } from '../../../../../src/contracts/weddingCopy';
import { isValidWeddingDateTime, parseLegacyWeddingTime } from '../../../../../src/contracts/weddingDateTime';
import { readEditorImageData, readNativeEditorMedia, isStableNativeMediaReference } from '../../lib/nativeEditorMedia';
import { normalizePhotoLayout } from '../../lib/weddingPhoto';
import { getWeddingIntroSettings } from '../../lib/weddingIntro';
import type { MobileInvitationPerson, MobileInvitationSeed } from '../../types/mobileInvitation';
import { getEditorPageData, getSimpleWeddingFields } from './weddingPageData';

function person({ name, order, phone, father, mother }: MobileInvitationPerson) {
  return {
    name, order, phone,
    father: father && { name: father.name, relation: father.relation, phone: father.phone },
    mother: mother && { name: mother.name, relation: mother.relation, phone: mother.phone },
  };
}

// "photos" stays native. The WebView receives only display fields and numeric positions,
// never the dashboard, editor session, original URLs, share metadata or storage tokens.
export function prepareLiveDraft(
  config: MobileInvitationSeed,
  showCountdown: boolean,
  draftIntro = config.weddingIntro,
) {
  if (!isValidWeddingDateTime(config.weddingDateTime)) throw new Error('예식 날짜와 시간을 확인해 주세요.');
  const { year, month, day, hour, minute } = config.weddingDateTime;
  const data = getEditorPageData(config);
  const simple = getSimpleWeddingFields(config);
  const time = parseLegacyWeddingTime(simple?.ceremony?.time ?? simple?.ceremonyTime ?? '');
  const photos: string[] = [];
  const positions = new Map<string, number>();
  function position(original: string, thumbnail?: string) {
    const current = positions.get(original);
    if (current !== undefined) return current;
    const index = photos.push(thumbnail?.trim() || original) - 1;
    positions.set(original, index);
    return index;
  }
  const cover = config.metadata?.images?.wedding?.trim();
  const { ceremony, reception, weddingCover, giftInfo } = data;
  const content = {
    cover: cover ? position(cover) : null,
    gallery: (data.galleryImages ?? []).slice(0, MAX_PREVIEW_PHOTOS - 1)
      .map((original, index) => position(original, data.galleryImageThumbnailUrls?.[index])),
    date: config.date, venue: simple?.venueName ?? config.venue, groomName: config.groomName, brideName: config.brideName,
    couple: { groom: person(config.couple.groom), bride: person(config.couple.bride) },
    weddingDateTime: { year, month, day, hour, minute, ...time },
    // The save payload omits unsupported settings. Keep the editor's explicit null
    // so an old introStyle cannot turn the opening back on in preview.
    weddingIntro: getWeddingIntroSettings({ ...config, weddingIntro: draftIntro }),
    showCountdown,
    pageData: {
      subtitle: data.subtitle, venueName: data.venueName,
      greetingMessage: (config.eventType ?? 'wedding') === 'wedding'
        ? resolveWeddingGreeting(data.greetingMessage) : data.greetingMessage,
      greetingAuthor: data.greetingAuthor,
      ceremonyAddress: data.ceremonyAddress, ceremonyTime: data.ceremonyTime, ceremonyTimeNote: data.ceremonyTimeNote, ceremonyContact: data.ceremonyContact,
      ceremony: ceremony && { time: ceremony.time, location: ceremony.location },
      reception: reception && { time: reception.time, location: reception.location },
      mapDescription: data.mapDescription, mapProviders: data.mapProviders,
      venueGuide: data.venueGuide?.map(({ title, content }) => ({ title, content })),
      wreathGuide: data.wreathGuide?.map(({ title, content }) => ({ title, content })),
      giftInfo: giftInfo && {
        message: giftInfo.message,
        groomAccounts: giftInfo.groomAccounts?.map(({ bank, accountNumber, accountHolder }) => ({ bank, accountNumber, accountHolder })),
        brideAccounts: giftInfo.brideAccounts?.map(({ bank, accountNumber, accountHolder }) => ({ bank, accountNumber, accountHolder })),
      },
      weddingCover: weddingCover && {
        focusX: weddingCover.focusX, focusY: weddingCover.focusY, textPosition: weddingCover.textPosition,
      },
      photoLayout: normalizePhotoLayout(data.photoLayout),
    },
  };
  return { photos, content };
}

// Legacy media is read without app credentials. Accept only this project's own bucket,
// the current invitation directory, a single image file and the original download query.
function isLegacyPhoto(url: string, slug: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(slug)) return false;
  const prefix = 'https://firebasestorage.googleapis.com/v0/b/invitation-35d60.firebasestorage.app/o/wedding-images%2F' + slug + '%2F';
  if (!url.startsWith(prefix)) return false;
  const [encoded, query, extra] = url.slice(prefix.length).split('?');
  if (extra !== undefined || !/^alt=media(?:&token=[A-Za-z0-9_-]{1,256})?$/.test(query)) return false;
  const file = decodeURIComponent(encoded);
  return encodeURIComponent(file) === encoded && file.length <= 250 && /\.(?:jpe?g|png|webp)$/i.test(file)
    && !/[\\/\u0000-\u001f\u007f%?#]/.test(file);
}

export async function readPreviewPhoto(...[input, fetchImage]: Parameters<typeof readNativeEditorMedia>) {
  if (isStableNativeMediaReference(input.reference)) return readNativeEditorMedia(input, fetchImage);
  const previewUrl = previewPageUrl(input.baseUrl, input.allowLocal);
  const sample = /^\/images\/home-wedding\/[a-z0-9-]+\.webp$/.test(input.reference);
  if (!previewUrl || input.signal.aborted || !input.token || !input.deviceId ||
    (!sample && !isLegacyPhoto(input.reference, input.slug))) throw new Error('미리보기에서 사용할 수 없는 사진입니다.');
  const response = await fetchImage(sample ? new URL(input.reference, previewUrl).href : input.reference, {
    method: 'GET', redirect: 'error', cache: 'no-store', credentials: 'omit', signal: input.signal,
  });
  return readEditorImageData(response, input.signal);
}
