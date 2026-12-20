import { useState } from 'react';
import { Linking } from 'react-native';
import { describeManualUpdate } from '../lib/customerSupport';
import { readPlayUpdate } from '../lib/playUpdates/usePlayUpdate';
import { ActionButton } from './ActionButton';
import { AppText } from './AppText';

const playListing = 'https://play.google.com/store/apps/details?id=kr.msgnote.mobileinvitation';

export function ManualPlayUpdate() {
  const [result, setResult] = useState<ReturnType<typeof describeManualUpdate>>();
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    setResult(undefined);
    try {
      setResult(describeManualUpdate(await readPlayUpdate()));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <ActionButton fullWidth variant="secondary" loading={checking} onPress={() => void check()}>
        업데이트 확인
      </ActionButton>
      {result ? <AppText accessibilityLiveRegion="polite" variant="muted">{result.label}</AppText> : null}
      {result?.available ? (
        <ActionButton fullWidth onPress={() => void Linking.openURL(playListing)
          .catch(() => setResult({ available: false, label: 'Google Play를 열지 못했습니다. 잠시 후 다시 시도해 주세요.' }))}>
          Google Play에서 열기
        </ActionButton>
      ) : null}
    </>
  );
}
