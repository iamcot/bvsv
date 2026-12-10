import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { c, font, radius } from '../theme';
import { initials } from '../lib/text';

export function Screen({
  children,
  scroll = true,
  footer,
  pad = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
  pad?: boolean;
}) {
  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[pad && s.pad, { paddingBottom: 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, pad && s.pad]}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

export function Hud({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Text style={s.hud}>{children}</Text>
    </View>
  );
}

export function Glass({
  children,
  style,
  onPress,
  tone,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  tone?: 'bad' | 'warn' | 'ok';
}) {
  const border =
    tone === 'bad'
      ? 'rgba(248,113,113,0.55)'
      : tone === 'warn'
        ? 'rgba(245,165,36,0.5)'
        : tone === 'ok'
          ? 'rgba(74,222,128,0.4)'
          : c.border;
  const inner = [s.glass, { borderColor: border }, style];
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [...inner, pressed && { opacity: 0.8 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={inner}>{children}</View>;
}

export function Btn({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  icon?: ReactNode;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = variant === 'primary' ? c.accent : variant === 'danger' ? 'rgba(248,113,113,0.15)' : c.glass;
  const color = variant === 'primary' ? c.ink : variant === 'danger' ? c.bad : c.text;
  const border =
    variant === 'primary' ? c.accentHi : variant === 'danger' ? 'rgba(248,113,113,0.5)' : c.border;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {icon}
      <Text style={[s.btnText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  tone = 'idle',
  active,
  onPress,
}: {
  label: string;
  tone?: 'ok' | 'warn' | 'bad' | 'idle' | 'accent';
  active?: boolean;
  onPress?: () => void;
}) {
  const col = tone === 'accent' ? c.accent : c[tone];
  const el = (
    <View
      style={[
        s.chip,
        {
          borderColor: active || !onPress ? col : c.borderSoft,
          backgroundColor: active ? `${col}33` : 'transparent',
        },
      ]}
    >
      <Text style={[s.chipText, { color: active || !onPress ? col : c.textDim }]}>{label}</Text>
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{el}</Pressable> : el;
}

export function Avatar({ name, size = 36, tone }: { name: string; size?: number; tone?: string }) {
  return (
    <View style={[s.avatar, { width: size, height: size, borderColor: tone ?? c.border }]}>
      <Text
        style={{ color: tone ?? c.accent, fontFamily: font.mono, fontSize: size * 0.36, fontWeight: '600' }}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

export function Kpi({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | number;
  tone?: 'ok' | 'warn' | 'bad';
}) {
  return (
    <Glass style={s.kpi}>
      <View style={s.kpiCorner} />
      <Text style={s.hud}>{label}</Text>
      <Text style={[s.kpiValue, tone && { color: c[tone] }]}>{value}</Text>
    </Glass>
  );
}

export function Field({ label, ...rest }: { label: string } & TextInputProps) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={[s.hud, { marginBottom: 6 }]}>{label}</Text>
      <TextInput placeholderTextColor={c.textMute} style={s.input} {...rest} />
    </View>
  );
}

export function Banner({ tone, children }: { tone: 'ok' | 'warn' | 'bad'; children: ReactNode }) {
  return (
    <View style={[s.banner, { borderColor: c[tone], backgroundColor: `${c[tone]}22` }]}>
      <Text style={{ color: c[tone], fontSize: 13, lineHeight: 18 }}>{children}</Text>
    </View>
  );
}

export function PhotoPlaceholder({
  taken,
  onToggle,
  label = 'Chụp ảnh',
}: {
  taken: boolean;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <Pressable
      onPress={onToggle}
      style={[s.photo, taken && { borderColor: c.ok, backgroundColor: 'rgba(74,222,128,0.10)' }]}
    >
      <Text
        style={{ color: taken ? c.ok : c.textDim, fontFamily: font.mono, fontSize: 12, letterSpacing: 1 }}
      >
        {taken ? '✓ ĐÃ CÓ ẢNH (giả lập)' : `◉ ${label.toUpperCase()}`}
      </Text>
      <Text style={{ color: c.textMute, fontSize: 11, marginTop: 4 }}>
        {taken ? 'Chạm để chụp lại' : 'Camera thật sẽ gắn ở bước sau'}
      </Text>
    </Pressable>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.ink },
  pad: { padding: 16 },
  hud: {
    fontFamily: font.mono,
    fontSize: 10.5,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: c.textMute,
    fontWeight: '500',
  },
  glass: { backgroundColor: c.glass, borderWidth: 1, borderRadius: radius, padding: 12 },
  btn: {
    minHeight: 52,
    borderRadius: radius,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  btnText: { fontSize: 15, fontWeight: '700' },
  chip: { borderWidth: 1, borderRadius: 2, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontFamily: font.mono, fontSize: 11, letterSpacing: 0.5 },
  avatar: {
    borderWidth: 1,
    borderRadius: radius,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(232,180,35,0.08)',
  },
  kpi: { flex: 1, padding: 10, overflow: 'hidden' },
  kpiCorner: { position: 'absolute', top: 0, left: 0, width: 14, height: 2, backgroundColor: c.accent },
  kpiValue: { fontFamily: font.mono, fontSize: 28, fontWeight: '700', color: c.text, marginTop: 2 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: radius,
    color: c.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    backgroundColor: c.glass,
  },
  banner: { borderWidth: 1, borderRadius: radius, padding: 10, marginBottom: 12 },
  photo: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.border,
    borderRadius: radius,
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    backgroundColor: c.glass,
  },
});
