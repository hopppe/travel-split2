import { Alert } from 'react-native';

import { AppError } from './firebase';
import { t, type TKey } from './i18n';

const MAP: Record<string, TKey> = {
  offline: 'error_offline',
  has_balance: 'error_has_balance',
  invalid_code: 'error_invalid_code',
  already_claimed: 'error_already_claimed',
  not_found: 'error_not_found',
  'firestore/permission-denied': 'error_permission',
  'firestore/unavailable': 'error_offline',
  'auth/invalid-email': 'err_email',
  'auth/weak-password': 'err_password',
  'auth/wrong-password': 'err_wrong_password',
  'auth/invalid-credential': 'err_wrong_password',
  'auth/user-not-found': 'err_wrong_password',
  'auth/email-already-in-use': 'err_email_in_use',
  'auth/credential-already-in-use': 'err_email_in_use',
  'auth/too-many-requests': 'err_too_many',
  'auth/requires-recent-login': 'err_recent_login',
  'auth/network-request-failed': 'error_offline',
};

export function errorText(e: unknown): string {
  const code = e instanceof AppError ? e.code : String((e as any)?.code ?? '');
  const key = MAP[code];
  if (key) return t(key);
  console.warn('[error]', code, (e as any)?.message ?? e);
  return t('error_generic');
}

export function showError(e: unknown) {
  Alert.alert(t('error_title'), errorText(e));
}

export function confirm(title: string, body: string, action: string, onYes: () => void, destructive = true) {
  Alert.alert(title, body, [
    { text: t('cancel'), style: 'cancel' },
    { text: action, style: destructive ? 'destructive' : 'default', onPress: onYes },
  ]);
}
