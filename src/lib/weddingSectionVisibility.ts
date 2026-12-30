import type { InvitationPageSeed, InvitationThemePageDataOverride } from '@/types/invitationPage';

export function weddingSectionVisibility(config: InvitationPageSeed) {
  const data = config.pageData;
  const gift = data?.giftInfo;
  return {
    groomFamily: data?.showGroomFamily !== false,
    brideFamily: data?.showBrideFamily !== false,
    accounts: data?.showAccounts ?? Boolean(
      gift?.groomAccounts?.length || gift?.brideAccounts?.length || gift?.message?.trim()
    ),
    wreath: data?.showWreathGuide ?? Boolean(data?.wreathGuide?.length),
  };
}

// Apply only explicit opt-outs. In particular, an empty base section must never
// hide an existing legacy design override. Do not mutate the editor's draft.
export function projectWeddingGuestSections<T extends InvitationPageSeed>(page: T): T {
  const data = page.pageData;
  if (!data || (page.eventType ?? 'wedding') !== 'wedding') return page;
  const hideGroom = data.showGroomFamily === false;
  const hideBride = data.showBrideFamily === false;
  const hideAccounts = data.showAccounts === false;
  const hideWreath = data.showWreathGuide === false;
  if (!hideGroom && !hideBride && !hideAccounts && !hideWreath) return page;

  function project<D extends InvitationThemePageDataOverride>(source: D): D {
    const visible = { ...source };
    if (hideGroom && source.groom) visible.groom = { name: source.groom.name };
    if (hideBride && source.bride) visible.bride = { name: source.bride.name };
    if (hideAccounts) delete visible.giftInfo;
    if (hideWreath) delete visible.wreathGuide;
    return visible;
  }

  const pageData = project(data);
  if (data.themeOverrides) {
    pageData.themeOverrides = Object.fromEntries(
      Object.entries(data.themeOverrides).map(([key, override]) => [key, override && project(override)])
    );
  }
  const couple = { ...page.couple };
  if (hideGroom) couple.groom = { name: page.couple.groom.name };
  if (hideBride) couple.bride = { name: page.couple.bride.name };
  return { ...page, couple, pageData };
}
