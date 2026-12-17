import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { saveName } from '@/lib/session';
import { useApp } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { OrDivider, SocialSignIn } from '@/ui/SocialSignIn';
import { Button, Field, IconButton, Txt, haptic } from '@/ui/kit';

// Two calm steps: a hello screen, then "what should friends call you?".
// No account needed: a name is enough. Apple/Google are offered as an optional backup.
export default function Welcome() {
  const profile = useApp((s) => s.profile);
  const [step, setStep] = useState<'hello' | 'name'>('hello');
  if (profile) return <Redirect href="/" />;
  return step === 'hello' ? <Hello onStart={() => setStep('name')} /> : <NameStep onBack={() => setStep('hello')} />;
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
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View entering={FadeIn.duration(700)} style={{ width: 240, height: 240, borderRadius: 120, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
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
        <Button title={t('welcome_have_account')} kind="ghost" onPress={() => router.push('/account?mode=signin')} />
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
