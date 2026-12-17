import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { Globe2, Link2, ScanLine } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';
import { saveName } from '@/lib/session';
import { useApp } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { SocialSignIn } from '@/ui/SocialSignIn';
import { Button, Field, Row, Txt, haptic } from '@/ui/kit';

export default function Welcome() {
  const { c } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const profile = useApp((s) => s.profile);
  const pendingInvite = useApp((s) => s.pendingInvite);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Keep the name field and button in view above the keyboard.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => scroll.current?.scrollToEnd({ animated: true }));
    return () => sub.remove();
  }, []);

  if (profile) return <Redirect href="/" />;

  const next = () => {
    if (pendingInvite) {
      useApp.setState({ pendingInvite: null });
      router.replace(`/join/${pendingInvite}`);
    } else router.replace('/');
  };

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

  const points = [
    { icon: <ScanLine size={20} color={c.primary} />, text: t('welcome_point_1') },
    { icon: <Globe2 size={20} color={c.primary} />, text: t('welcome_point_2') },
    { icon: <Link2 size={20} color={c.primary} />, text: t('welcome_point_3') },
  ];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <ScrollView ref={scroll} contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <Animated.View entering={FadeInDown.duration(500)}>
          <Image source={require('../../assets/images/pie.png')} style={{ width: 84, height: 84 }} contentFit="contain" />
          <Txt v="title" style={{ marginTop: 20, fontSize: 32, lineHeight: 38 }}>
            {t('welcome_title')}
          </Txt>
          <Txt v="body" color={c.text2} style={{ marginTop: 12, lineHeight: 22 }}>
            {t('welcome_sub')}
          </Txt>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(500)} style={{ marginTop: 26, gap: 12 }}>
          {points.map((p, i) => (
            <Row key={i}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>{p.icon}</View>
              <Txt v="bodyStrong" style={{ flex: 1 }}>
                {p.text}
              </Txt>
            </Row>
          ))}
        </Animated.View>

        <View style={{ flex: 1, minHeight: 30 }} />

        <Animated.View entering={FadeInDown.delay(240).duration(500)} style={{ gap: 12 }}>
          <Field
            label={t('welcome_name_label')}
            placeholder={t('welcome_name_placeholder')}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="givenName"
            returnKeyType="go"
            onSubmitEditing={start}
            maxLength={40}
          />
          <Button title={t('welcome_start')} onPress={start} disabled={!name.trim()} loading={busy} />
          <SocialSignIn onDone={afterSocial} name={name} />
          <Button title={t('welcome_have_account')} kind="ghost" onPress={() => router.push('/account?mode=signin')} />
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
