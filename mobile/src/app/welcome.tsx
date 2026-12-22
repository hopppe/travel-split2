import { Image } from 'expo-image';
import { Redirect, Stack, router } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { saveName } from '@/lib/session';
import { useApp } from '@/lib/store';
import { ForceLight, useTheme } from '@/lib/theme';
import { OrDivider, SocialSignIn } from '@/ui/SocialSignIn';
import { Button, Field, IconButton, Txt, haptic } from '@/ui/kit';

// Two calm steps: a hello screen, then "what should friends call you?".
// No account needed: a name is enough. Apple/Google are offered as an optional backup.
export default function Welcome() {
  const profile = useApp((s) => s.profile);
  const [step, setStep] = useState<'hello' | 'name'>('hello');
  if (profile) return <Redirect href="/" />;
  // Onboarding is always bright and light, whatever the phone's appearance.
  return (
    <ForceLight.Provider value>
      {/* iOS status bar is per screen (view-controller based), so set it here. */}
      <Stack.Screen options={{ statusBarStyle: 'dark' }} />
      {step === 'hello' ? <Hello onStart={() => setStep('name')} /> : <NameStep onBack={() => setStep('hello')} />}
    </ForceLight.Provider>
  );
}

// Soft blobs in the app icon's colors.
const BLOBS = [
  { color: '#FFC21A', size: 320, top: -120, start: -110, opacity: 0.35 },
  { color: '#22C55E', size: 260, top: 140, end: -150, opacity: 0.22 },
  { color: '#FF4B3E', size: 240, bottom: 120, start: -140, opacity: 0.16 },
  { color: '#FF7A1A', size: 300, bottom: -170, end: -90, opacity: 0.22 },
] as const;

function Blobs({ faint }: { faint?: boolean }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, overflow: 'hidden' }}>
      {BLOBS.map((b, i) => {
        const { color, size, opacity, ...pos } = b;
        return <View key={i} style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: faint ? opacity * 0.45 : opacity, ...pos }} />;
      })}
    </View>
  );
}

function next() {
  const pendingInvite = useApp.getState().pendingInvite;
  if (pendingInvite) {
    useApp.setState({ pendingInvite: null });
    router.replace(`/join/${pendingInvite}`);
  } else router.replace('/');
}

function Hello({ onStart }: { onStart: () => void }) {
  const { c } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const float = useSharedValue(0);
  useEffect(() => {
    float.value = withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [float]);
  const pieStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -10 * float.value }, { rotate: `${-4 + 8 * float.value}deg` }] }));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top, paddingBottom: insets.bottom + 20, paddingHorizontal: 24 }}>
      <Blobs />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          entering={FadeIn.duration(700)}
          style={{
            width: 230,
            height: 230,
            borderRadius: 115,
            backgroundColor: '#FFFFFF',
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: '#F2600C',
            shadowOpacity: 0.18,
            shadowRadius: 30,
            shadowOffset: { width: 0, height: 14 },
            elevation: 8,
          }}
        >
          <Animated.View style={pieStyle}>
            <Image source={require('../../assets/images/pie.png')} style={{ width: 150, height: 150 }} contentFit="contain" />
          </Animated.View>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(150).duration(600)} style={{ marginTop: 44, alignItems: 'center' }}>
          <Txt v="hero" style={{ textAlign: 'center', fontSize: 38, lineHeight: 44 }}>
            {t('welcome_title')}
          </Txt>
          <Txt v="body" color={c.text2} style={{ marginTop: 14, textAlign: 'center', lineHeight: 23, maxWidth: 320 }}>
            {t('welcome_sub')}
          </Txt>
        </Animated.View>
      </View>
      <Animated.View entering={FadeInDown.delay(300).duration(600)} style={{ gap: 6 }}>
        <Button
          title={t('welcome_start')}
          onPress={() => {
            haptic.light();
            onStart();
          }}
        />
        <View style={{ flexDirection: 'row' }}>
          <Button title={t('welcome_have_invite')} kind="ghost" small onPress={() => router.push('/join')} style={{ flex: 1 }} />
          <Button title={t('account_sign_in_btn')} kind="ghost" small onPress={() => router.push('/account?mode=signin')} style={{ flex: 1 }} />
        </View>
      </Animated.View>
    </View>
  );
}

function NameStep({ onBack }: { onBack: () => void }) {
  const { c } = useTheme();
  const { t, rtl } = useT();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Keep the name field and button in view above the keyboard.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => scroll.current?.scrollToEnd({ animated: true }));
    return () => sub.remove();
  }, []);
  const Chevron = rtl ? ChevronRight : ChevronLeft;

  const start = async () => {
    if (!name.trim()) return;
    setBusy(true);
    haptic.success();
    await saveName(name);
    setBusy(false);
    next();
  };

  // Apple/Google: continue once we have a name (Apple can withhold it; then the field above is used).
  const afterSocial = () => {
    if (useApp.getState().profile?.name) next();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <Blobs faint />
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 20 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ marginStart: -8, alignItems: 'flex-start' }}>
          <IconButton label={t('back')} tone="clear" icon={<Chevron size={24} color={c.text} />} onPress={onBack} />
        </View>
        <Animated.View entering={FadeInDown.duration(450)} style={{ marginTop: 24, gap: 10 }}>
          <Txt v="title" style={{ fontSize: 32, lineHeight: 38 }}>
            {t('welcome_name_title')}
          </Txt>
          <Txt v="body" color={c.text2} style={{ lineHeight: 22 }}>
            {t('welcome_name_sub')}
          </Txt>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(100).duration(450)} style={{ marginTop: 28, gap: 14 }}>
          <Field
            placeholder={t('welcome_name_placeholder')}
            value={name}
            onChangeText={setName}
            autoFocus
            autoCapitalize="words"
            autoComplete="name"
            textContentType="givenName"
            returnKeyType="go"
            onSubmitEditing={start}
            maxLength={40}
          />
          <Button title={t('welcome_continue')} onPress={start} disabled={!name.trim()} loading={busy} />
        </Animated.View>

        <View style={{ flex: 1, minHeight: 36 }} />

        <Animated.View entering={FadeInDown.delay(200).duration(450)} style={{ gap: 14 }}>
          <OrDivider label={t('welcome_or_sign_in')} />
          <SocialSignIn onDone={afterSocial} name={name} />
          <Txt v="caption" style={{ textAlign: 'center' }}>
            {t('welcome_sign_in_why')}
          </Txt>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
