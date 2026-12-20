import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { getStoredString, setStoredString } from '../../../lib/storage';
import { encodeEditorDraft, reviewEditorDraft } from '../editorDraft';
import type { ManageFormState } from '../shared';

type Options = {
  open: boolean; apiBaseUrl: string; slug?: string; identity?: string;
  baseline: ManageFormState; form: ManageFormState; dirty: boolean; version?: number; step: number;
};
type Saved = NonNullable<ReturnType<typeof reviewEditorDraft>>;
type Store = { scope: string; key: string; draft?: Saved };

// SecureStore writes must finish in order even if the editor is closed and reopened.
let pending = Promise.resolve();
const sensitive = { sensitive: true };

export function useEditorRecovery({ open, apiBaseUrl, slug, identity, baseline, form, dirty, version, step }: Options) {
  const scope = open && Platform.OS !== 'web' && slug && identity
    ? JSON.stringify([apiBaseUrl, slug, identity]) : '';
  const [store, setStore] = useState<Store>();
  const [error, setError] = useState('');
  const [savedLocally, setSavedLocally] = useState(false);
  const latest = useRef({ baseline, version });
  latest.current = { baseline, version };
  const key = scope && store?.scope === scope ? store.key : '';
  const draft = key ? store?.draft : undefined;
  const checking = Boolean(scope && store?.scope !== scope);
  const revision = useRef(0);
  const queued = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    let active = true;
    revision.current++;
    setStore(undefined);
    setError('');
    setSavedLocally(false);
    if (!scope) return;
    void (async () => {
      const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, scope);
      const name = 'wedding-draft-v1-' + hash;
      await pending;
      const raw = await getStoredString(name, sensitive);
      if (!active) return;
      const { baseline: saved, version: rev } = latest.current;
      const restored = raw && rev !== undefined ? reviewEditorDraft(raw, saved, rev, name) : null;
      if (raw && !restored) {
        setError('이전 임시본이 만료되었거나 내용을 확인할 수 없습니다.');
        pending = setStoredString(name, null, sensitive).catch(() => {});
      }
      setStore({ scope, key: name, draft: restored ?? undefined });
    })().catch(() => {
      if (!active) return;
      setStore({ scope, key: '' });
      setError('이 기기에서 임시 저장을 사용할 수 없습니다. 내용 저장을 눌러 주세요.');
    });
    return () => { active = false; };
  }, [scope]);

  const write = useCallback((value: string | null) => {
    if (!key) return;
    const request = ++revision.current;
    pending = pending.then(async () => {
      await setStoredString(key, value, sensitive);
      if (request !== revision.current) return;
      setSavedLocally(Boolean(value));
      setError('');
    }).catch(() => {
      if (request !== revision.current) return;
      setSavedLocally(false);
      setError('기기에 임시 저장하지 못했습니다. 닫기 전에 내용 저장을 눌러 주세요.');
    });
  }, [key]);

  useEffect(() => {
    if (!key || draft || !dirty || version === undefined) return;
    const flush = () => {
      if (queued.current !== flush) return;
      queued.current = undefined;
      write(encodeEditorDraft(baseline, form, version, step, Date.now(), key));
    };
    revision.current++;
    setSavedLocally(false);
    queued.current = flush;
    const timer = setTimeout(flush, 650);
    return () => clearTimeout(timer);
  }, [key, draft, dirty, version, baseline, form, step, write]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') queued.current?.();
    });
    return () => {
      sub.remove();
      queued.current?.();
    };
  }, [scope]);

  const clear = useCallback(() => {
    queued.current = undefined;
    write(null);
  }, [write]);

  function choose(restore: boolean) {
    if (!restore) clear();
    setStore(current => current && { ...current, draft: undefined });
  }

  return { checking, draft, choose, clear, error, savedLocally };
}
