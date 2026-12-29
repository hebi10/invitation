import { Pressable, Switch, View } from 'react-native';

import { Disclosure } from '../../../../components/Disclosure';
import { AppText } from '../../../../components/AppText';
import { SectionCard } from '../../../../components/SectionCard';
import { MusicAudition } from '../MusicAudition';
import { usePreferences } from '../../../../contexts/PreferencesContext';
import type { MobileMusicCategory } from '../../../../types/mobileInvitation';
import type {
  ManageFormState,
  ManageStringFieldKey,
  MusicDropdownPanel,
} from '../../shared';
import { manageStyles } from '../../manageStyles';

type MusicEditorStepProps = {
  previewOpen?: boolean;
  form: ManageFormState;
  supportsMusicFeature: boolean;
  musicLibraryLoading: boolean;
  musicCategories: MobileMusicCategory[];
  openMusicDropdown: MusicDropdownPanel;
  selectedMusicCategoryLabel: string;
  selectedMusicTrackLabel: string;
  availableMusicTracks: MobileMusicCategory['tracks'];
  onUpdateField: (field: ManageStringFieldKey, value: string) => void;
  onSetMusicEnabled: (enabled: boolean) => void;
  onToggleMusicDropdown: (panel: MusicDropdownPanel) => void;
  onSelectMusicCategory: (categoryId: string) => void;
  onSelectMusicTrack: (trackId: string) => void;
};

export function MusicEditorStep({
  previewOpen,
  form,
  supportsMusicFeature,
  musicLibraryLoading,
  musicCategories,
  openMusicDropdown,
  selectedMusicCategoryLabel,
  selectedMusicTrackLabel,
  availableMusicTracks,
  onUpdateField,
  onSetMusicEnabled,
  onToggleMusicDropdown,
  onSelectMusicCategory,
  onSelectMusicTrack,
}: MusicEditorStepProps) {
  const { palette } = usePreferences();

  const selectedTrack = availableMusicTracks.find(item => item.id === form.musicTrackId);
  return (
    <SectionCard compact title="배경음악 설정"
      headerAction={supportsMusicFeature ? (
        <Switch accessibilityLabel="배경음악 사용" value={form.musicEnabled}
          trackColor={{ false: palette.cardBorder, true: palette.buttonPrimary }}
          thumbColor={palette.surface} hitSlop={10} onValueChange={onSetMusicEnabled} />
      ) : null}
    >
      {supportsMusicFeature ? form.musicEnabled ? (
        <>
          <AppText accessibilityLiveRegion="polite">
            {musicLibraryLoading ? '음악 목록을 불러오는 중입니다.'
              : !selectedTrack && form.musicTrackId ? '기존 곡을 유지합니다. 목록에서 다른 곡을 선택할 수 있습니다.' : selectedMusicTrackLabel}
          </AppText>
          {!previewOpen ? (
            <MusicAudition key={form.musicTrackId}
              value={form.musicVolume}
              url={selectedTrack?.previewUrl}
              onChange={value => onUpdateField('musicVolume', value)} />
          ) : null}
          <Disclosure title={form.musicTrackId ? '곡 변경' : '곡 선택'}
            defaultExpanded={!form.musicTrackId || openMusicDropdown !== null}
            onExpandedChange={expanded => { if (!expanded) onToggleMusicDropdown(null); }}>
            <View style={manageStyles.dropdownField}>
              <AppText variant="caption" style={manageStyles.dropdownLabel}>
                음악 카테고리
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`음악 카테고리, ${selectedMusicCategoryLabel}`}
                accessibilityState={{ expanded: openMusicDropdown === 'category', disabled: !form.musicEnabled || musicLibraryLoading }}
                disabled={!form.musicEnabled || musicLibraryLoading}
                onPress={() =>
                  onToggleMusicDropdown(openMusicDropdown === 'category' ? null : 'category')
                }
                style={[
                  manageStyles.dropdownButton,
                  {
                    backgroundColor: palette.buttonSecondary,
                    borderColor:
                      openMusicDropdown === 'category' ? palette.buttonPrimary : palette.buttonSecondary,
                    opacity: !form.musicEnabled || musicLibraryLoading ? 0.5 : 1,
                  },
                ]}
              >
                <AppText style={manageStyles.dropdownButtonText}>
                  {selectedMusicCategoryLabel}
                </AppText>
                <AppText variant="caption" style={manageStyles.dropdownArrow}>
                  {openMusicDropdown === 'category' ? '▲' : '▼'}
                </AppText>
              </Pressable>

              {openMusicDropdown === 'category' ? (
                <View
                  style={[
                    manageStyles.dropdownList,
                    { borderColor: palette.cardBorder, backgroundColor: palette.surface },
                  ]}
                >
                  {musicCategories.length ? (
                    musicCategories.map((category) => {
                      const selected = category.id === form.musicCategoryId;

                      return (
                        <Pressable
                          key={`music-category-${category.id}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          onPress={() => onSelectMusicCategory(category.id)}
                          style={[
                            manageStyles.dropdownOption,
                            {
                              borderColor: selected ? palette.buttonPrimary : palette.buttonSecondary,
                              backgroundColor: selected ? palette.buttonSelected : palette.buttonSecondary,
                            },
                          ]}
                        >
                          <View style={manageStyles.dropdownOptionCopy}>
                            <AppText style={manageStyles.dropdownOptionTitle}>
                              {category.label}
                            </AppText>
                            <AppText variant="caption" style={manageStyles.dropdownOptionMeta}>
                              {category.tracks.length}곡
                            </AppText>
                            {selected ? (
                              <AppText variant="caption" color={palette.accent} style={manageStyles.dropdownOptionSelected}>
                                선택됨
                              </AppText>
                            ) : null}
                          </View>
                        </Pressable>
                      );
                    })
                  ) : (
                    <AppText variant="caption" style={manageStyles.helperText}>
                      등록된 카테고리가 없습니다.
                    </AppText>
                  )}
                </View>
              ) : null}
            </View>

            <View style={manageStyles.dropdownField}>
              <AppText variant="caption" style={manageStyles.dropdownLabel}>
                곡 선택
              </AppText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`곡 선택, ${selectedMusicTrackLabel}`}
                accessibilityState={{ expanded: openMusicDropdown === 'track', disabled: !form.musicEnabled || musicLibraryLoading || availableMusicTracks.length === 0 }}
                disabled={!form.musicEnabled || musicLibraryLoading || availableMusicTracks.length === 0}
                onPress={() =>
                  onToggleMusicDropdown(openMusicDropdown === 'track' ? null : 'track')
                }
                style={[
                  manageStyles.dropdownButton,
                  {
                    backgroundColor: palette.buttonSecondary,
                    borderColor:
                      openMusicDropdown === 'track' ? palette.buttonPrimary : palette.buttonSecondary,
                    opacity:
                      !form.musicEnabled || musicLibraryLoading || availableMusicTracks.length === 0
                        ? 0.5
                        : 1,
                  },
                ]}
              >
                <AppText style={manageStyles.dropdownButtonText}>
                  {selectedMusicTrackLabel}
                </AppText>
                <AppText variant="caption" style={manageStyles.dropdownArrow}>
                  {openMusicDropdown === 'track' ? '▲' : '▼'}
                </AppText>
              </Pressable>

              {openMusicDropdown === 'track' ? (
                <View
                  style={[
                    manageStyles.dropdownList,
                    { borderColor: palette.cardBorder, backgroundColor: palette.surface },
                  ]}
                >
                  {availableMusicTracks.length ? (
                    availableMusicTracks.map((track) => {
                      const selected = track.id === form.musicTrackId;

                      return (
                        <Pressable
                          key={`music-track-${track.id}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          onPress={() => onSelectMusicTrack(track.id)}
                          style={[
                            manageStyles.dropdownOption,
                            {
                              borderColor: selected ? palette.buttonPrimary : palette.buttonSecondary,
                              backgroundColor: selected ? palette.buttonSelected : palette.buttonSecondary,
                            },
                          ]}
                        >
                          <View style={manageStyles.dropdownOptionCopy}>
                            <AppText style={manageStyles.dropdownOptionTitle}>
                              {track.title}
                            </AppText>
                            <AppText variant="caption" style={manageStyles.dropdownOptionMeta}>
                              {track.artist}
                            </AppText>
                            {selected ? (
                              <AppText variant="caption" color={palette.accent} style={manageStyles.dropdownOptionSelected}>
                                선택됨
                              </AppText>
                            ) : null}
                          </View>
                        </Pressable>
                      );
                    })
                  ) : (
                    <AppText variant="caption" style={manageStyles.helperText}>
                      등록된 곡이 없습니다.
                    </AppText>
                  )}
                </View>
              ) : null}
            </View>
          </Disclosure>
        </>
      ) : null : (
        <AppText variant="muted" style={manageStyles.helperText}>
          이 청첩장에서는 배경음악 기능을 사용할 수 없습니다.
        </AppText>
      )}
    </SectionCard>
  );
}
