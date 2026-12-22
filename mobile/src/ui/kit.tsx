import * as Haptics from 'expo-haptics';
import { router, useCanGoBack } from 'expo-router';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { type ReactNode, forwardRef, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextProps,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { FadeInDown, ZoomIn, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials, money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { avatarColor, radius, useTheme } from '@/lib/theme';

/** Characters typed into `before` to get `after`, wherever the cursor was. */
function inserted(before: string, after: string) {
  let p = 0;
  while (p < before.length && after[p] === before[p]) p++;
  let q = 0;
  while (q < before.length - p && after[after.length - 1 - q] === before[before.length - 1 - q]) q++;
  return after.slice(p, after.length - q);
}

type NumberInputProps = React.ComponentProps<typeof TextInput> & { ref?: React.Ref<React.ComponentRef<typeof TextInput>> };

/** TextInput for numbers: tapping it selects the value, and the first key typed replaces it. */
export function NumberInput({ ref: outerRef, ...props }: NumberInputProps) {
  const { c } = useTheme();
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  const fresh = useRef(false);
  // After a replace, the native field can show the old text for a few keystrokes.
  const lag = useRef<{ native: string; ours: string } | null>(null);
  return (
    <TextInput
      keyboardType="decimal-pad"
      selectionColor={c.primary}
      {...props}
      ref={(node) => {
        ref.current = node;
        if (typeof outerRef === 'function') outerRef(node);
        else if (outerRef) (outerRef as React.RefObject<typeof node>).current = node;
      }}
      onFocus={(e) => {
        props.onFocus?.(e);
        const len = (props.value ?? '').length;
        fresh.current = len > 0;
        lag.current = null;
        if (len) setTimeout(() => ref.current?.setSelection(0, len), 0);
      }}
      onChangeText={(v) => {
        const prev = props.value ?? '';
        let out = v;
        if (lag.current && v.length > lag.current.native.length) out = lag.current.ours + inserted(lag.current.native, v);
        else if (lag.current && v.length < lag.current.native.length) out = lag.current.ours.slice(0, -(lag.current.native.length - v.length));
        else if (fresh.current && v.length > prev.length) out = inserted(prev, v);
        lag.current = out !== v ? { native: v, ours: out } : null;
        fresh.current = false;
        props.onChangeText?.(out);
      }}
    />
  );
}

export const haptic = {
  tap: () => Haptics.selectionAsync().catch(() => {}),
  light: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  warn: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}),
};

// ---------- motion ----------

/** Shared spring presets. Snappy for controls, soft for content. */
export const springs = {
  snappy: { damping: 22, stiffness: 320, mass: 0.7 },
  soft: { damping: 18, stiffness: 180, mass: 0.9 },
};

/** Follows `target` with an ease-out glide, so changing numbers roll instead of jumping. */
export function useTween(target: number, { ms = 480, from }: { ms?: number; from?: number } = {}) {
  const [v, setV] = useState(from ?? target);
  const cur = useRef(from ?? target);
  useEffect(() => {
    const start = cur.current;
    if (start === target) return;
    const t0 = Date.now();
    let raf = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - t0) / ms);
      cur.current = start + (target - start) * (1 - Math.pow(1 - p, 3));
      setV(cur.current);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** Money text that rolls to its new value. `countUp` starts from zero on first show. */
export function AmountText({ value, currency, countUp, ...rest }: React.ComponentProps<typeof Txt> & { value: number; currency: string; countUp?: boolean }) {
  const v = useTween(value, { from: countUp ? 0 : undefined });
  return <Txt {...rest}>{money(v, currency)}</Txt>;
}

/** Progress bar that springs from empty to `pct` (0 to 1) when shown or changed. */
export function GrowBar({ pct, color, height = 10, delay = 0 }: { pct: number; color: string; height?: number; delay?: number }) {
  const { c } = useTheme();
  const sx = useSharedValue(0);
  useEffect(() => {
    const id = setTimeout(() => (sx.value = withSpring(Math.max(0, Math.min(1, pct)), springs.soft)), delay);
    return () => clearTimeout(id);
  }, [pct, delay, sx]);
  const a = useAnimatedStyle(() => ({ width: `${Math.max(0, sx.value) * 100}%` }));
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: c.surface2, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: color }, a]} />
    </View>
  );
}

// ---------- text ----------

type Variant = 'hero' | 'title' | 'h2' | 'h3' | 'body' | 'bodyStrong' | 'sub' | 'caption' | 'label' | 'mono';

const VARIANTS: Record<Variant, object> = {
  hero: { fontSize: 40, fontWeight: '800', letterSpacing: -1 },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  h2: { fontSize: 22, fontWeight: '700', letterSpacing: -0.3 },
  h3: { fontSize: 17, fontWeight: '700' },
  body: { fontSize: 16, fontWeight: '400' },
  bodyStrong: { fontSize: 16, fontWeight: '600' },
  sub: { fontSize: 14, fontWeight: '500' },
  caption: { fontSize: 12, fontWeight: '500' },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  mono: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
};

export function Txt({
  v = 'body',
  color,
  style,
  center,
  ...rest
}: TextProps & { v?: Variant; color?: string; center?: boolean }) {
  const { c } = useTheme();
  const { rtl } = useT();
  const dim = v === 'sub' || v === 'caption' || v === 'label';
  return (
    <Text
      {...rest}
      style={[
        VARIANTS[v] as any,
        rtl && { letterSpacing: 0 }, // Arabic letters join; Android also measures spaced Arabic too narrow
        { color: color ?? (dim ? c.text2 : c.text), writingDirection: rtl ? 'rtl' : 'ltr' },
        center && { textAlign: 'center' },
        style,
      ]}
    />
  );
}

// ---------- pressables ----------

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Tap({ style, children, scale = 0.97, haptics = true, onPress, ...rest }: PressableProps & { scale?: number; haptics?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e) => {
        s.value = withSpring(scale, springs.snappy);
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.value = withSpring(1, springs.soft);
        rest.onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptics) haptic.tap();
        onPress?.(e);
      }}
      style={[style as any, a]}
    >
      {children}
    </AnimatedPressable>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  style,
  small,
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const { c } = useTheme();
  const bg = { primary: c.primary, secondary: c.primarySoft, ghost: 'transparent', danger: c.redSoft }[kind];
  const fg = { primary: c.onPrimary, secondary: c.primary, ghost: c.primary, danger: c.red }[kind];
  return (
    <Tap
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        {
          height: small ? 40 : 54,
          paddingHorizontal: small ? 14 : 20,
          borderRadius: small ? 12 : 16,
          backgroundColor: bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon}
      {!loading && (
        <Txt v={small ? 'sub' : 'bodyStrong'} color={fg} style={{ fontWeight: '700' }}>
          {title}
        </Txt>
      )}
    </Tap>
  );
}

export function IconButton({ icon, onPress, label, tone = 'surface', size = 40 }: { icon: ReactNode; onPress?: () => void; label: string; tone?: 'surface' | 'soft' | 'clear' | 'primary'; size?: number }) {
  const { c } = useTheme();
  const bg = { surface: c.surface, soft: c.surface2, clear: 'transparent', primary: c.primary }[tone];
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}
    >
      {icon}
    </Tap>
  );
}

// ---------- layout ----------

export function Card({ children, style, onPress, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; padded?: boolean }) {
  const { c, dark } = useTheme();
  const base: ViewStyle = {
    backgroundColor: c.surface,
    borderRadius: radius.l,
    padding: padded ? 16 : 0,
    ...(dark
      ? { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }
      : { shadowColor: '#1B1F3B', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 4 }, elevation: 1 }),
  };
  if (onPress)
    return (
      <Tap onPress={onPress} style={[base, style]} scale={0.98}>
        {children}
      </Tap>
    );
  return <View style={[base, style]}>{children}</View>;
}

export function Row({ children, style, gap = 12 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginStart: inset }} />;
}

export function Header({
  title,
  subtitle,
  right,
  close,
  onClose,
  back = true,
  large,
}: {
  title?: string;
  subtitle?: string;
  right?: ReactNode;
  close?: boolean;
  /** Runs instead of going back when the close button is pressed. */
  onClose?: () => void;
  back?: boolean;
  large?: boolean;
}) {
  const { c } = useTheme();
  const { t, rtl } = useT();
  const insets = useSafeAreaInsets();
  const Chevron = rtl ? ChevronRight : ChevronLeft;
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  // A modal opened straight from a link has nothing beneath it, so iOS shows it full screen.
  const canGoBack = useCanGoBack();
  const sheet = close && Platform.OS === 'ios' && canGoBack;
  return (
    <View style={{ paddingTop: sheet ? 14 : close ? insets.top + 8 : insets.top + 6, paddingHorizontal: 16, paddingBottom: 8, backgroundColor: c.bg }}>
      <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
        <View style={{ width: 44 }}>
          {close ? (
            <IconButton label={t('close')} tone="soft" icon={<X size={20} color={c.text} />} onPress={onClose ?? goBack} size={36} />
          ) : back ? (
            <IconButton label={t('back')} tone="surface" icon={<Chevron size={22} color={c.text} />} onPress={goBack} />
          ) : null}
        </View>
        {!large && (
          <View style={{ flex: 1, alignItems: 'center' }}>
            {!!title && (
              <Txt v="h3" numberOfLines={1}>
                {title}
              </Txt>
            )}
            {!!subtitle && (
              <Txt v="caption" numberOfLines={1}>
                {subtitle}
              </Txt>
            )}
          </View>
        )}
        <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
      </Row>
      {large && !!title && (
        <Txt v="title" style={{ marginTop: 8 }}>
          {title}
        </Txt>
      )}
    </View>
  );
}

export function Screen({ children, scroll = true, pad = true, bottom }: { children: ReactNode; scroll?: boolean; pad?: boolean; bottom?: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardHeight();
  // iOS insets the scroll view itself; on Android leave room under the content for the keyboard.
  const androidKb = Platform.OS === 'android' ? kb : 0;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ padding: pad ? 16 : 0, paddingBottom: (bottom ? 110 : 40) + insets.bottom + androidKb }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        children
      )}
      {bottom && <BottomBar>{bottom}</BottomBar>}
    </View>
  );
}

/**
 * Keyboard height from the bottom of the screen. Android is edge-to-edge, so the window no longer resizes for the
 * keyboard there either, and it reports the height without the navigation bar underneath.
 */
export function useKeyboardHeight() {
  const [h, setH] = useState(0);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setH(e.endCoordinates.height));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return h && Platform.OS === 'android' ? h + insets.bottom : h;
}

/** Action bar pinned to the bottom that rides above the keyboard. */
export function BottomBar({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardHeight();
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: kb, paddingHorizontal: 16, paddingTop: 10, paddingBottom: kb ? 10 : Math.max(insets.bottom, 16), backgroundColor: c.bg }}>
      {children}
    </View>
  );
}

export function Section({ title, children, right, style }: { title?: string; children: ReactNode; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: 22 }, style]}>
      {(title || right) && (
        <Row style={{ justifyContent: 'space-between', marginBottom: 10, paddingHorizontal: 4 }}>
          {title ? <Txt v="label">{title}</Txt> : <View />}
          {right}
        </Row>
      )}
      {children}
    </View>
  );
}

// ---------- inputs ----------

export const Field = forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { label?: string; big?: boolean; prefix?: ReactNode; containerStyle?: StyleProp<ViewStyle> }>(
  function Field({ label, big, prefix, style, containerStyle, ...rest }, ref) {
    const { c, dark } = useTheme();
    const { rtl } = useT();
    const [focus, setFocus] = useState(false);
    return (
      <View style={containerStyle}>
        {!!label && (
          <Txt v="label" style={{ marginBottom: 8, marginStart: 4 }}>
            {label}
          </Txt>
        )}
        <Row
          gap={8}
          style={{
            backgroundColor: c.surface,
            borderRadius: radius.m,
            borderWidth: 1.5,
            borderColor: focus ? c.primary : c.line,
            paddingHorizontal: 14,
            minHeight: big ? 64 : 52,
          }}
        >
          {prefix}
          <TextInput
            ref={ref}
            placeholderTextColor={c.text3}
            selectionColor={c.primary}
            keyboardAppearance={dark ? 'dark' : 'light'}
            {...rest}
            onFocus={(e) => {
              setFocus(true);
              rest.onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocus(false);
              rest.onBlur?.(e);
            }}
            style={[
              { flex: 1, color: c.text, fontSize: big ? 24 : 16, fontWeight: big ? '700' : '500', paddingVertical: 12, textAlign: rtl ? 'right' : 'left' },
              style,
            ]}
          />
        </Row>
      </View>
    );
  },
);

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: ReactNode }) {
  const { c } = useTheme();
  return (
    <Tap
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        height: 38,
        borderRadius: 19,
        backgroundColor: active ? c.primary : c.surface,
        borderWidth: 1,
        borderColor: active ? c.primary : c.line,
      }}
    >
      {icon}
      <Txt v="sub" color={active ? c.onPrimary : c.text} style={{ fontWeight: '600' }}>
        {label}
      </Txt>
    </Tap>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const { c, dark } = useTheme();
  const { rtl } = useT();
  const [w, setW] = useState(0);
  const n = options.length;
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const seg = w ? (w - 8) / n : 0;
  const pos = (rtl ? n - 1 - idx : idx) * seg;
  const x = useSharedValue(pos);
  const placed = useRef(false);
  useEffect(() => {
    if (!seg) return;
    // First layout: jump into place. After that: spring to the picked tab.
    x.value = placed.current ? withSpring(pos, springs.snappy) : pos;
    placed.current = true;
  }, [pos, seg, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', backgroundColor: c.surface2, borderRadius: 14, padding: 4 }}>
      {seg > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              top: 4,
              bottom: 4,
              left: 4,
              width: seg,
              borderRadius: 11,
              backgroundColor: dark ? '#40332A' : c.surface,
              shadowColor: '#000',
              shadowOpacity: 0.08,
              shadowRadius: 6,
              shadowOffset: { width: 0, height: 2 },
              elevation: 1,
            },
            pill,
          ]}
        />
      )}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            scale={0.95}
            style={{ flex: 1, height: 38, alignItems: 'center', justifyContent: 'center' }}
          >
            <Txt v="sub" color={on ? c.text : c.text2} style={{ fontWeight: on ? '700' : '600' }}>
              {o.label}
            </Txt>
          </Tap>
        );
      })}
    </View>
  );
}

// ---------- people ----------

export function Avatar({ name, id, size = 40, ring, faded }: { name: string; id: string; size?: number; ring?: boolean; faded?: boolean }) {
  const { c } = useTheme();
  const color = avatarColor(id || name);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: faded ? c.surface2 : color,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: ring ? 2.5 : faded ? 1.5 : 0,
        borderColor: ring ? c.surface : c.text3,
        borderStyle: faded ? 'dashed' : 'solid',
      }}
    >
      <Text style={{ color: faded ? c.text2 : '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials(name)}</Text>
    </View>
  );
}

export function AvatarStack({ people, size = 28, max = 4 }: { people: { id: string; name: string }[]; size?: number; max?: number }) {
  const { c } = useTheme();
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <Row gap={0}>
      {shown.map((p, i) => (
        <View key={p.id} style={{ marginStart: i ? -size * 0.3 : 0 }}>
          <Avatar name={p.name} id={p.id} size={size} ring />
        </View>
      ))}
      {extra > 0 && (
        <View style={{ marginStart: -size * 0.3, width: size, height: size, borderRadius: size / 2, backgroundColor: c.surface2, borderWidth: 2.5, borderColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Txt v="caption" style={{ fontSize: size * 0.36 }}>
            {`\u200E+${extra}`}
          </Txt>
        </View>
      )}
    </Row>
  );
}

export function ListRow({ title, subtitle, left, right, onPress, chevron = true, danger }: { title: string; subtitle?: string; left?: ReactNode; right?: ReactNode; onPress?: () => void; chevron?: boolean; danger?: boolean }) {
  const { c } = useTheme();
  const { rtl } = useT();
  const Ch = rtl ? ChevronLeft : ChevronRight;
  const body = (
    <Row style={{ paddingVertical: 13, paddingHorizontal: 16, minHeight: 56 }}>
      {left}
      <View style={{ flex: 1 }}>
        <Txt v="bodyStrong" color={danger ? c.red : undefined} numberOfLines={1}>
          {title}
        </Txt>
        {!!subtitle && (
          <Txt v="caption" numberOfLines={2} style={{ marginTop: 2 }}>
            {subtitle}
          </Txt>
        )}
      </View>
      {right}
      {onPress && chevron && <Ch size={18} color={c.text3} />}
    </Row>
  );
  return onPress ? (
    <Tap onPress={onPress} scale={0.99}>
      {body}
    </Tap>
  ) : (
    body
  );
}

export function Empty({ emoji, title, body, action }: { emoji: string; title: string; body?: string; action?: ReactNode }) {
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24, gap: 10 }}>
      <Animated.Text entering={ZoomIn.springify().damping(12).delay(80)} style={{ fontSize: 56 }}>
        {emoji}
      </Animated.Text>
      <Txt v="h3" center>
        {title}
      </Txt>
      {!!body && (
        <Txt v="sub" center style={{ maxWidth: 300 }}>
          {body}
        </Txt>
      )}
      {action && <View style={{ marginTop: 8 }}>{action}</View>}
    </Animated.View>
  );
}
