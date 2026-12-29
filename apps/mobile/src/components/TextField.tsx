import { createContext, useContext, useRef, useState, type Ref } from 'react';

import {
  StyleSheet,
  TextInput,
  type TextInputProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
  View,
} from 'react-native';

import { APP_CONTROL_MIN_HEIGHT, getScaledTypography } from '../constants/uiTokens';
import { useVisualPreferences } from '../contexts/PreferencesContext';
import { AppText, type AppTextVariant } from './AppText';

type SupportedTextFieldProps = Pick<
  TextInputProps,
  | 'autoFocus'
  | 'autoCapitalize'
  | 'autoCorrect'
  | 'editable'
  | 'keyboardType'
  | 'maxLength'
  | 'onSubmitEditing'
  | 'returnKeyType'
  | 'secureTextEntry'
  | 'accessibilityLabel'
  | 'accessibilityHint'
>;

export const TextFieldFocusContext = createContext<{
  focus: (anchor: View, next?: () => void) => void;
  blur: (anchor: View) => void;
} | null>(null);

type TextFieldProps = SupportedTextFieldProps & {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  helperText?: string;
  errorText?: string;
  labelVariant?: AppTextVariant;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  inputRef?: Ref<TextInput>;
  nextInput?: () => void;
  hideLabel?: boolean;
};

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  multiline = false,
  autoCorrect,
  autoCapitalize = 'sentences',
  keyboardType,
  returnKeyType,
  onSubmitEditing,
  editable = true,
  maxLength,
  accessibilityLabel,
  accessibilityHint,
  helperText,
  errorText,
  labelVariant = 'caption',
  containerStyle,
  inputStyle,
  inputRef,
  nextInput,
  autoFocus,
  hideLabel,
}: TextFieldProps) {
  const { palette, fontScale } = useVisualPreferences();
  const wrapper = useRef<View>(null);
  const focusContext = useContext(TextFieldFocusContext);
  const [focused, setFocused] = useState(false);
  const resolvedHint = [accessibilityHint ?? helperText, errorText].filter(Boolean).join(' ');

  return (
    <View ref={wrapper} collapsable={!focusContext} style={[styles.wrapper, containerStyle]}>
      {!hideLabel ? <AppText variant={labelVariant} style={styles.label}>{label}</AppText> : null}
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.textMuted}
        selectionColor={palette.focus}
        cursorColor={palette.focus}
        autoFocus={autoFocus}
        onFocus={() => {
          setFocused(true);
          if (wrapper.current) focusContext?.focus(wrapper.current, keyboardType === 'number-pad' ? nextInput : undefined);
        }}
        onBlur={() => {
          setFocused(false);
          if (wrapper.current) focusContext?.blur(wrapper.current);
        }}
        secureTextEntry={secureTextEntry}
        multiline={multiline}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        keyboardType={keyboardType}
        returnKeyType={nextInput ? 'next' : returnKeyType ?? (focusContext && !multiline ? 'done' : undefined)}
        submitBehavior={nextInput ? 'submit' : undefined}
        onSubmitEditing={nextInput ?? onSubmitEditing}
        editable={editable}
        maxLength={maxLength}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={resolvedHint || undefined}
        accessibilityState={{ disabled: !editable }}
        style={[
          styles.input,
          multiline ? styles.multiline : null,
          getScaledTypography('body', fontScale),
          {
            backgroundColor: palette.surface,
            borderColor: errorText ? palette.danger : focused ? palette.focus : palette.inputBorder,
            color: palette.text,
            opacity: editable ? 1 : 0.6,
          },
          inputStyle,
        ]}
      />
      {errorText ? (
        <AppText variant="caption" color={palette.danger} accessibilityRole="alert">
          {errorText}
        </AppText>
      ) : null}
      {helperText ? (
        <AppText variant="muted" style={styles.helperText}>
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  label: {
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 0,
    minHeight: APP_CONTROL_MIN_HEIGHT,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  multiline: {
    minHeight: 92,
    textAlignVertical: 'top',
  },
  helperText: {
    marginTop: -2,
  },
});
