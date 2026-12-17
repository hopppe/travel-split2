import { Alert } from 'react-native';

import { AppError } from './api';
import { t, type TKey } from './i18n';

const MAP: Record<string, TKey> = {
  offline: 'error_offline',
  has_balance: 'error_has_balance',
  invalid_code: 'error_invalid_code',
  already_claimed: 'error_already_claimed',
  not_found: 'error_not_found',
  forbidden: 'error_permission',
  conflict: 'error_generic',
  server: 'error_server',
  invalid_email: 'err_email',
  weak_password: 'err_password',
  wrong_password: 'err_wrong_password',
  email_in_use: 'err_email_in_use',
  reset_unavailable: 'err_reset_unavailable',
  auth: 'error_permission',
  social_token: 'err_social_token',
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
