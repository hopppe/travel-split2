import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { errorText } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import { createAccount, resetPassword, signInWithEmail } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import { OrDivider, SocialSignIn } from '@/ui/SocialSignIn';
import { Button, Field, Header, Txt, haptic } from '@/ui/kit';
import { goHome } from '@/lib/nav';

export default function Account() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const { c } = useTheme();
  const { t } = useT();
  const [mode, setMode] = useState<'create' | 'signin'>(params.mode === 'signin' ? 'signin' : 'create');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const valid = /^\S+@\S+\.\S+$/.test(email.trim()) && password.length >= 6;

  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr(t('err_email'));
    if (password.length < 6) return setErr(t('err_password'));
    setErr(null);
    setBusy(true);
    try {
      if (mode === 'create') await createAccount(email, password);
      else await signInWithEmail(email, password);
      haptic.success();
      goHome();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr(t('err_email'));
    try {
      await resetPassword(email);
      Alert.alert(t('reset_sent'));
    } catch (e) {
      setErr(errorText(e));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header close />
      <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 40, gap: 14 }} keyboardShouldPersistTaps="handled">
        <Txt v="title" style={{ fontSize: 32, lineHeight: 38 }}>
          {mode === 'create' ? t('account_create_title') : t('account_sign_in_title')}
        </Txt>
        <Txt v="body" color={c.text2} style={{ lineHeight: 22 }}>
          {mode === 'create' ? t('account_create_sub') : t('account_sign_in_sub')}
        </Txt>
        <View style={{ marginTop: 14 }}>
          <SocialSignIn onDone={goHome} />
        </View>
        <View style={{ marginVertical: 6 }}>
          <OrDivider label={t('or_email')} />
        </View>
        <Field label={t('email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
        <Field
          label={t('password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
          textContentType={mode === 'create' ? 'newPassword' : 'password'}
          placeholder={t('password_hint')}
          onSubmitEditing={submit}
          returnKeyType="go"
        />
        {!!err && (
          <Txt v="sub" color={c.red}>
            {err}
          </Txt>
        )}
        <Button title={mode === 'create' ? t('account_create_btn') : t('account_sign_in_btn')} onPress={submit} loading={busy} disabled={!valid} style={{ marginTop: 6 }} />
        {mode === 'signin' && <Button title={t('forgot_password')} kind="ghost" onPress={forgot} />}
        <Button
          title={mode === 'create' ? t('account_switch_to_sign_in') : t('account_switch_to_create')}
          kind="ghost"
          onPress={() => {
            setErr(null);
            setMode(mode === 'create' ? 'signin' : 'create');
          }}
        />
      </ScrollView>
    </View>
  );
}
