import Slider from '@react-native-community/slider';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { ActionButton } from '../../../components/ActionButton';
import { AppText } from '../../../components/AppText';
import { useVisualPreferences } from '../../../contexts/PreferencesContext';
import { DEFAULT_MUSIC_VOLUME, parseOptionalNumber } from '../shared';

function Clip({ uri, volume, onEnd }: {
  uri: string; volume: number; onEnd: (failed?: boolean) => void;
}) {
  const player = useAudioPlayer(uri, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);
  useEffect(() => { player.volume = volume; }, [player, volume]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') onEnd();
    });
    try { player.play(); } catch { onEnd(true); }
    return () => sub.remove();
  }, [player, onEnd]);
  useEffect(() => {
    if (status.isLoaded) return;
    const timer = setTimeout(() => onEnd(true), 12000);
    return () => clearTimeout(timer);
  }, [status.isLoaded, onEnd]);
  useEffect(() => {
    if (status.playbackState === 'error') onEnd(true);
    else if (status.currentTime >= 15 || status.didJustFinish) onEnd();
  }, [status.playbackState, status.currentTime, status.didJustFinish, onEnd]);
  return <ActionButton onPress={() => onEnd()} fullWidth>
    {status.isLoaded ? `정지 · ${Math.floor(status.currentTime)}초 / 15초` : '불러오는 중 · 취소'}
  </ActionButton>;
}

export function MusicAudition({ url, value, onChange }: {
  url?: string; value: string; onChange: (value: string) => void;
}) {
  const { palette } = useVisualPreferences();
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const percent = Math.round(Math.min(1, Math.max(0, parseOptionalNumber(value) ?? DEFAULT_MUSIC_VOLUME)) * 100);
  const stop = useCallback((error = false) => {
    setPlaying(false);
    setFailed(error);
  }, []);
  const playable = url?.startsWith('https://firebasestorage.googleapis.com/v0/b/');
  return (
    <View style={{ gap: 8 }}>
      <AppText>음량 {percent === 0 ? '0% · 무음' : `${percent}%`}</AppText>
      <Slider accessibilityLabel="배경음악 음량" accessibilityValue={{ min: 0, max: 100, now: percent }}
        minimumValue={0} maximumValue={100} step={1} value={percent} style={{ height: 44 }}
        minimumTrackTintColor={palette.accent} maximumTrackTintColor={palette.cardBorder} thumbTintColor={palette.accent}
        onValueChange={next => onChange(String(next / 100))} />
      {playing && playable && url
        ? <Clip uri={url} volume={percent / 100} onEnd={stop} />
        : <ActionButton fullWidth variant="secondary" disabled={!playable || percent === 0}
            onPress={() => { setFailed(false); setPlaying(true); }}>15초 미리듣기</ActionButton>}
      {failed ? <AppText accessibilityRole="alert" color={palette.danger}>곡을 불러오지 못했습니다. 연결을 확인하고 다시 시도해 주세요.</AppText> : null}
      {!playable ? <AppText variant="caption">미리듣기 가능한 곡을 선택해 주세요.</AppText> : null}
    </View>
  );
}
