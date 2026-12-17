// "Continue with Apple / Google" buttons. Apple shows on iOS only (its native button).
// Google needs the OAuth client ids in app.json extra.googleSignIn.
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { errorText } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import { signInWithProvider } from '@/lib/session';
import { useTheme } from '@/lib/theme';
import { Button, Txt, haptic } from './kit';

const google = (Constants.expoConfig?.extra as any)?.googleSignIn as { iosClientId?: string; webClientId?: string } | undefined;
const googleReady = !!google?.webClientId && (Platform.OS !== 'ios' || !!google?.iosClientId);

let googleConfigured = false;
function googleModule() {
  // Required lazily so a build without the native module (Expo Go, web) still runs.
  const m = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  if (!googleConfigured) {
    m.GoogleSignin.configure({ webClientId: google!.webClientId, iosClientId: google!.iosClientId });
    googleConfigured = true;
  }
  return m;
}

function GoogleG() {
  return (
    <Svg width={18} height={18} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

export function SocialSignIn({ onDone, name }: { onDone: () => void; name?: string }) {
  const { c, dark } = useTheme();
  const { t } = useT();
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState<'apple' | 'google' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setApple).catch(() => setApple(false));
  }, []);

  if (!apple && !googleReady) return null;

  const run = async (provider: 'apple' | 'google', fn: () => Promise<boolean>) => {
    setErr(null);
    setBusy(provider);
    try {
      if (await fn()) {
        haptic.success();
        onDone();
      }
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const signInApple = () =>
    run('apple', async () => {
      try {
        const cred = await AppleAuthentication.signInAsync({
          requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
        });
        if (!cred.identityToken) throw new Error('no identity token');
        // Apple sends the name only the first time someone signs in.
        const given = cred.fullName?.givenName?.trim() || name?.trim() || undefined;
        await signInWithProvider('apple', cred.identityToken, { name: given, code: cred.authorizationCode ?? undefined });
        return true;
      } catch (e: any) {
        if (e?.code === 'ERR_REQUEST_CANCELED') return false;
        // No Apple Account on the device: iOS already showed its own "sign in in Settings" alert.
        if (e?.code === 'ERR_REQUEST_UNKNOWN') {
          console.warn('Apple sign-in unavailable', e);
          return false;
        }
        throw e;
      }
    });

  const signInGoogle = () =>
    run('google', async () => {
      const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = googleModule();
      try {
        if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const res = await GoogleSignin.signIn();
        if (!isSuccessResponse(res)) return false; // cancelled
        const token = res.data.idToken;
        if (!token) throw new Error('no id token');
        await signInWithProvider('google', token, { name: res.data.user.givenName?.trim() || name?.trim() || undefined });
        // We only need Google once; sign out of the SDK so the account picker shows next time.
        GoogleSignin.signOut().catch(() => {});
        return true;
      } catch (e) {
        if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) return false;
        throw e;
      }
    });

  return (
    <View style={{ gap: 10 }}>
      {apple && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={16}
          style={{ height: 54, width: '100%', opacity: busy ? 0.6 : 1 }}
          onPress={() => !busy && signInApple()}
        />
      )}
      {googleReady && (
        <Button
          title={t('continue_with_google')}
          kind="secondary"
          icon={<GoogleG />}
          loading={busy === 'google'}
          disabled={!!busy}
          onPress={signInGoogle}
          style={{ backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}
        />
      )}
      {!!err && (
        <Txt v="sub" color={c.red}>
          {err}
        </Txt>
      )}
    </View>
  );
}

/** A thin "—— label ——" divider between sign-in options. */
export function OrDivider({ label }: { label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
      <Txt v="caption">{label}</Txt>
      <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
    </View>
  );
}
