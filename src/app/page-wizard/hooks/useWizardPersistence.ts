import { DEFAULT_INVITATION_PRODUCT_TIER, INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS } from '@/lib/invitationProductPolicy';
import { useCallback, useRef } from 'react';

import {
  buildInvitationVariants,
  createInvitationVariantAvailability,
  getAvailableInvitationVariantKeys,
  type InvitationVariantKey,
} from '@/lib/invitationVariants';

import { normalizeInvitationPageSlugBase } from '@/services/invitationPageService';
import type {
  InvitationPageSeed,
  InvitationThemeKey,
} from '@/types/invitationPage';
import type { EventTypeKey } from '@/lib/eventTypes';

import {
  PLACEHOLDER_BRIDE,
  PLACEHOLDER_GROOM,
  prepareWizardConfigForSave,
} from '../pageWizardData';
import {
  WizardVersionConflictError,
  type WizardPersistenceGateway,
} from '../wizardPersistenceGateway';
import { resolveWizardPublishedState } from '../pageWizardWorkspaceState';
import type { WizardMutationGuard } from '../wizardImageUploadState';

export type WizardDraftCreationState = {
  slug: string;
  createdFresh: boolean;
  config?: InvitationPageSeed;
  version?: number | null;
};

export type WizardPersistDraftOptions = {
  publish?: boolean;
  requestPublicationReview?: true;
  successMessage?: string;
  silent?: boolean;
};

export function useWizardPersistence({
  formState,
  storedConfig,
  previewFormState,
  eventType,
  defaultTheme,
  published,
  resolvedPersistedSlug,
  slugInput,
  defaultSeedSlug,
  isAdminLoggedIn,
  setPersistedSlug,
  setSlugInput,
  setFormState,
  setPublished,
  setLastSavedAt,
  setIsSaving,
  normalizeFormState,
  showNotice,
  showErrorNotice,
  onPersisted,
  gateway,
  persistedVersion,
  setPersistedVersion,
  onVersionConflict,
  mutationGuard,
}: {
  formState: InvitationPageSeed | null;
  storedConfig?: InvitationPageSeed | null;
  previewFormState: InvitationPageSeed | null;
  eventType: EventTypeKey;
  defaultTheme: InvitationThemeKey;
  published: boolean;
  resolvedPersistedSlug: string | null;
  slugInput: string;
  defaultSeedSlug: string | null;
  isAdminLoggedIn: boolean;
  setPersistedSlug: (value: string | null) => void;
  setSlugInput: (value: string) => void;
  setFormState: (value: InvitationPageSeed) => void;
  setPublished: (value: boolean) => void;
  setLastSavedAt: (value: Date | null) => void;
  setIsSaving: (value: boolean) => void;
  normalizeFormState: (config: InvitationPageSeed) => InvitationPageSeed;
  showNotice: (
    tone: 'success' | 'error' | 'neutral',
    message: string,
    source?: 'general' | 'save' | 'validation'
  ) => void;
  showErrorNotice: (
    error: unknown,
    fallback?: string,
    source?: 'general' | 'save' | 'validation'
  ) => void;
  onPersisted?: (input: {
    slug: string;
    config: InvitationPageSeed;
    published: boolean;
    createdFresh: boolean;
    version: number;
  }) => Promise<void> | void;
  gateway: WizardPersistenceGateway;
  persistedVersion: number | null;
  setPersistedVersion: (value: number | null) => void;
  onVersionConflict?: () => void;
  mutationGuard: WizardMutationGuard;
}) {
  const savingRef = useRef(false);
  const ensureDraftCreated = useCallback(async (): Promise<WizardDraftCreationState> => {
    if (resolvedPersistedSlug) {
      return {
        slug: resolvedPersistedSlug,
        createdFresh: false,
        version: persistedVersion,
      };
    }

    if (!isAdminLoggedIn) {
      throw new Error('관리자 계정으로 로그인한 뒤 청첩장을 생성할 수 있습니다.');
    }

    if (!defaultSeedSlug) {
      throw new Error('기본 템플릿을 찾을 수 없습니다.');
    }

    const normalizedSlug = normalizeInvitationPageSlugBase(slugInput);
    if (!normalizedSlug) {
      throw new Error('올바른 페이지 주소를 먼저 입력해 주세요.');
    }

    const created = await gateway.createDraft({
      seedSlug: defaultSeedSlug,
      slugBase: normalizedSlug,
      eventType,
      groomName: previewFormState?.couple.groom.name || PLACEHOLDER_GROOM,
      brideName: previewFormState?.couple.bride.name || PLACEHOLDER_BRIDE,
      published: false,
      defaultTheme,
      productTier: DEFAULT_INVITATION_PRODUCT_TIER,
      initialDisplayPeriodMonths: INVITATION_INITIAL_DISPLAY_PERIOD_MONTHS,
    });
    const normalizedCreatedConfig = normalizeFormState(created.config);

    if (eventType === 'birthday') {
      normalizedCreatedConfig.pageData = {
        ...normalizedCreatedConfig.pageData,
        birthdayTheme: previewFormState?.pageData?.birthdayTheme,
      };
    }

    if (eventType === 'first-birthday' && previewFormState?.displayName.trim()) {
      const babyName = previewFormState.displayName.trim();
      normalizedCreatedConfig.displayName = babyName;
      normalizedCreatedConfig.description =
        previewFormState.description.trim() ||
        `${babyName}의 첫 번째 생일잔치에 초대합니다.`;
      normalizedCreatedConfig.groomName = '';
      normalizedCreatedConfig.brideName = '';
      normalizedCreatedConfig.couple.groom.name = '';
      normalizedCreatedConfig.couple.bride.name = '';
      normalizedCreatedConfig.metadata.title = babyName;
      normalizedCreatedConfig.metadata.description =
        normalizedCreatedConfig.metadata.description.trim() ||
        normalizedCreatedConfig.description;
      normalizedCreatedConfig.metadata.openGraph.title = babyName;
      normalizedCreatedConfig.metadata.openGraph.description =
        normalizedCreatedConfig.metadata.openGraph.description.trim() ||
        normalizedCreatedConfig.description;
      normalizedCreatedConfig.metadata.twitter.title = babyName;
      normalizedCreatedConfig.metadata.twitter.description =
        normalizedCreatedConfig.metadata.twitter.description.trim() ||
        normalizedCreatedConfig.description;

      if (normalizedCreatedConfig.pageData) {
        normalizedCreatedConfig.pageData.subtitle =
          normalizedCreatedConfig.pageData.subtitle?.trim() ||
          '첫 번째 생일잔치에 초대합니다';
        normalizedCreatedConfig.pageData.greetingAuthor = '아빠 · 엄마';
      }
    }

    setPersistedSlug(created.slug);
    setSlugInput(created.slug);
    setFormState(normalizedCreatedConfig);
    setPublished(false);
    setLastSavedAt(new Date());
    setPersistedVersion(created.version);

    if (created.slug !== normalizedSlug) {
      showNotice(
        'neutral',
        `입력한 주소가 이미 사용 중이어서 ${created.slug}로 자동 조정했습니다.`
      );
    }

    return {
      slug: created.slug,
      createdFresh: true,
      config: normalizedCreatedConfig,
      version: created.version,
    };
  }, [
    defaultSeedSlug,
    defaultTheme,
    eventType,
    gateway,
    isAdminLoggedIn,
    normalizeFormState,
    persistedVersion,
    previewFormState,
    resolvedPersistedSlug,
    setFormState,
    setLastSavedAt,
    setPersistedSlug,
    setPublished,
    setPersistedVersion,
    setSlugInput,
    showNotice,
    slugInput,
  ]);

  const persistDraft = useCallback(
    async (options?: WizardPersistDraftOptions): Promise<string | null> => {
      if (!formState || savingRef.current) {
        return null;
      }

      const releaseMutation = mutationGuard.tryStart();
      if (!releaseMutation) {
        showNotice('neutral', '이미지 업로드가 끝난 뒤 저장해 주세요.');
        return null;
      }

      savingRef.current = true;
      setIsSaving(true);

      try {
        const draftState = await ensureDraftCreated();
        const nextSlug = draftState.slug;

        // The creation API reserves the address; persist the editor content as well.
        const sourceConfig = formState;
        const prepared = prepareWizardConfigForSave(sourceConfig, nextSlug, storedConfig);
        if (draftState.config?.weddingDesignAccess) {
          prepared.weddingDesignAccess = draftState.config.weddingDesignAccess;
        }
        const currentAvailableVariantKeys = getAvailableInvitationVariantKeys(
          sourceConfig.variants
        );
        const nextAvailableVariantKeys =
          currentAvailableVariantKeys.length > 1
            ? currentAvailableVariantKeys
            : [defaultTheme as InvitationVariantKey];

        prepared.variants = buildInvitationVariants(nextSlug, prepared.displayName, {
          availability: createInvitationVariantAvailability(nextAvailableVariantKeys),
        });
        const nextPublished = resolveWizardPublishedState(published, options?.publish);

        if (draftState.createdFresh) setFormState(prepared);

        const savedEditableConfig = await gateway.save({
          slug: nextSlug,
          config: prepared,
          published: nextPublished,
          defaultTheme,
          expectedVersion: draftState.version ?? persistedVersion,
          isAdmin: isAdminLoggedIn,
          changePublication: nextPublished !== published,
          requestPublicationReview: options?.requestPublicationReview,
        });

        const normalized = normalizeFormState(savedEditableConfig.config ?? prepared);
        setFormState(normalized);
        if (options?.publish !== undefined) {
          setPublished(savedEditableConfig.published ?? nextPublished);
        }
        setPersistedVersion(savedEditableConfig.version);
        setLastSavedAt(new Date());
        await onPersisted?.({
          slug: nextSlug,
          config: normalized,
          published: savedEditableConfig.published ?? nextPublished,
          createdFresh: draftState.createdFresh,
          version: savedEditableConfig.version,
        });

        if (!options?.silent) {
          showNotice(
            'success',
            options?.successMessage ??
              '변경사항을 저장했습니다.',
            'save'
          );
        }

        return nextSlug;
      } catch (error) {
        if (error instanceof WizardVersionConflictError) {
          onVersionConflict?.();
        }
        showErrorNotice(error, '청첩장을 저장하지 못했습니다.', 'save');
        return null;
      } finally {
        releaseMutation();
        savingRef.current = false;
        setIsSaving(false);
      }
    },
    [
      defaultTheme,
      ensureDraftCreated,
      formState,
      storedConfig,
      gateway,
      mutationGuard,
      isAdminLoggedIn,
      normalizeFormState,
      onVersionConflict,
      persistedVersion,
      published,
      setFormState,
      setIsSaving,
      setLastSavedAt,
      setPublished,
      setPersistedVersion,
      showErrorNotice,
      showNotice,
      onPersisted,
    ]
  );

  return {
    ensureDraftCreated,
    persistDraft,
  };
}
