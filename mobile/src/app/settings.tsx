import * as Application from 'expo-application';
import { router } from 'expo-router';
import { Bell, Check, Coins, Globe, LogOut, Mail, MessageSquare, Moon, Palette, Share2, Shield, Star, Trash2, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Linking, Platform, Pressable, Share, Switch, View } from 'react-native';

import { currencyInfo, ratesUpdatedAt } from '@/lib/currency';
import { confirm, showError } from '@/lib/errors';
import { shortDate } from '@/lib/format';
import { applyLanguage, useT } from '@/lib/i18n';
import { openStoreReview } from '@/lib/review';
import { deleteAccount, logOut, saveName, setNotifications, syncLanguage } from '@/lib/session';
import { type Settings, useApp } from '@/lib/store';
import { ACCENTS, useTheme } from '@/lib/theme';
import { CurrencyPicker } from '@/ui/CurrencyPicker';
import { Card, Divider, Field, Header, ListRow, Row, Screen, Section, Segmented, Txt, haptic } from '@/ui/kit';

export default function SettingsScreen() {
  const { c } = useTheme();
  const { t, lang } = useT();
  const profile = useApp((s) => s.profile);
  const settings = useApp((s) => s.settings);
  const setSettings = useApp((s) => s.setSettings);
  const isAnonymous = useApp((s) => s.isAnonymous);
  const provider = useApp((s) => s.provider);
  const [name, setName] = useState(profile?.name ?? '');
  const [pick, setPick] = useState(false);

  const commitName = (text?: string) => {
    const v = (text ?? name).trim();
    if (v && v !== profile?.name) saveName(v);
  };

  const signOut = () => {
    const go = () =>
      logOut()
        .then(() => {
          if (router.canDismiss()) router.dismissAll();
          router.replace('/welcome');
        })
        .catch(showError);
    if (isAnonymous) confirm(t('settings_sign_out'), t('settings_sign_out_guest_warning'), t('settings_sign_out'), go);
    else go();
  };

  const del = () =>
    confirm(t('settings_delete_account'), t('settings_delete_account_body'), t('delete'), async () => {
      try {
        await deleteAccount();
        router.replace('/welcome');
      } catch (e) {
        showError(e);
      }
    });

  const setLang = (v: Settings['language']) => {
    setSettings({ language: v });
    void syncLanguage(); // notifications arrive in this language
    applyLanguage();
  };

  const rates = ratesUpdatedAt();
  const version = `${Application.nativeApplicationVersion ?? ''} (${Application.nativeBuildVersion ?? ''})`;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('settings_title')} />
      <Screen>
        <Section title={t('settings_profile')} style={{ marginTop: 4 }}>
          <Field accessibilityLabel={t('settings_name')} placeholder={t('settings_name')} value={name} onChangeText={setName} onBlur={() => commitName()} onSubmitEditing={(e) => commitName(e.nativeEvent.text)} returnKeyType="done" maxLength={40} prefix={<UserRound size={18} color={c.text3} />} />
        </Section>

        <Section title={t('settings_account')}>
          <Card padded={false}>
            {isAnonymous ? (
              <>
                <View style={{ padding: 16, gap: 4 }}>
                  <Txt v="bodyStrong">{t('settings_guest')}</Txt>
                  <Txt v="caption">{t('settings_guest_hint')}</Txt>
                </View>
                <Divider />
                <ListRow title={t('settings_create_account')} left={<Shield size={20} color={c.primary} />} onPress={() => router.push('/account?mode=create')} />
                <Divider inset={52} />
                <ListRow title={t('settings_sign_in')} left={<Mail size={20} color={c.primary} />} onPress={() => router.push('/account?mode=signin')} />
              </>
            ) : (
              <ListRow
                title={provider === 'apple' || provider === 'google' ? t('settings_signed_in_with', { provider: provider === 'apple' ? 'Apple' : 'Google' }) : t('settings_signed_in_as', { email: profile?.email ?? '' })}
                subtitle={provider === 'apple' || provider === 'google' ? profile?.email || undefined : undefined}
                left={<Mail size={20} color={c.primary} />}
                chevron={false}
              />
            )}
          </Card>
        </Section>

        <Section title={t('settings_preferences')}>
          <Card style={{ gap: 16 }}>
            <View style={{ gap: 8 }}>
              <Row gap={6}>
                <Globe size={14} color={c.text2} />
                <Txt v="sub" style={{ fontWeight: '700' }}>
                  {t('settings_language')}
                </Txt>
              </Row>
              <Segmented<Settings['language']>
                value={settings.language}
                onChange={setLang}
                options={[
                  { value: 'system', label: t('lang_system') },
                  { value: 'en', label: t('lang_en') },
                  { value: 'ar', label: t('lang_ar') },
                ]}
              />
            </View>
            <View style={{ gap: 8 }}>
              <Row gap={6}>
                <Moon size={14} color={c.text2} />
                <Txt v="sub" style={{ fontWeight: '700' }}>
                  {t('settings_theme')}
                </Txt>
              </Row>
              <Segmented<Settings['theme']>
                value={settings.theme}
                onChange={(v) => setSettings({ theme: v })}
                options={[
                  { value: 'system', label: t('theme_system') },
                  { value: 'light', label: t('theme_light') },
                  { value: 'dark', label: t('theme_dark') },
                ]}
              />
            </View>
            <View style={{ gap: 10 }}>
              <Row gap={6}>
                <Palette size={14} color={c.text2} />
                <Txt v="sub" style={{ fontWeight: '700' }}>
                  {t('settings_accent')}
                </Txt>
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                {(Object.keys(ACCENTS) as Settings['accent'][]).map((k) => {
                  const on = settings.accent === k;
                  return (
                    <Pressable
                      key={k}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={t(`accent_${k}`)}
                      onPress={() => {
                        haptic.light();
                        setSettings({ accent: k });
                      }}
                      style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: on ? ACCENTS[k].swatch : 'transparent', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: ACCENTS[k].swatch, alignItems: 'center', justifyContent: 'center' }}>
                        {on && <Check size={16} color="#fff" strokeWidth={3} />}
                      </View>
                    </Pressable>
                  );
                })}
              </Row>
            </View>
          </Card>
          <Card padded={false} style={{ marginTop: 10 }}>
            <ListRow
              title={t('settings_default_currency')}
              subtitle={`${settings.defaultCurrency} · ${currencyInfo(settings.defaultCurrency).name}`}
              left={<Coins size={20} color={c.primary} />}
              onPress={() => setPick(true)}
            />
            <Divider inset={52} />
            <ListRow
              title={t('settings_notifications')}
              subtitle={t('settings_notifications_hint')}
              left={<Bell size={20} color={c.primary} />}
              right={<Switch value={settings.notifications} onValueChange={(v) => setNotifications(v).catch(showError)} trackColor={{ true: c.primary }} thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined} />}
              chevron={false}
            />
          </Card>
        </Section>

        <Section title={t('settings_about')}>
          <Card padded={false}>
            <ListRow title={t('settings_rate')} left={<Star size={20} color={c.amber} />} onPress={openStoreReview} />
            <Divider inset={52} />
            <ListRow title={t('settings_share_app')} left={<Share2 size={20} color={c.primary} />} onPress={() => Share.share({ message: t('share_app_message') })} />
            <Divider inset={52} />
            <ListRow title={t('settings_feedback')} left={<MessageSquare size={20} color={c.primary} />} onPress={() => Linking.openURL('mailto:support@ingenuitylabs.net?subject=EquiSplit%20feedback').catch(() => Alert.alert('support@ingenuitylabs.net'))} />
            <Divider inset={52} />
            <ListRow title={t('settings_privacy')} left={<Shield size={20} color={c.primary} />} onPress={() => Linking.openURL('https://www.ingenuitylabs.net/equisplit/privacy')} />
          </Card>
        </Section>

        <Section>
          <Card padded={false}>
            <ListRow title={t('settings_sign_out')} left={<LogOut size={20} color={c.red} />} danger onPress={signOut} chevron={false} />
            <Divider inset={52} />
            <ListRow title={t('settings_delete_account')} left={<Trash2 size={20} color={c.red} />} danger onPress={del} chevron={false} />
          </Card>
        </Section>

        <View style={{ alignItems: 'center', marginTop: 24, gap: 4 }}>
          <Txt v="caption">{t('settings_version', { v: version })}</Txt>
          {!!rates && <Txt v="caption">{t('settings_rates_updated', { date: shortDate(new Date(rates), lang) })}</Txt>}
        </View>
      </Screen>
      <CurrencyPicker title={t('settings_default_currency')} visible={pick} value={settings.defaultCurrency} onClose={() => setPick(false)} onPick={(code) => setSettings({ defaultCurrency: code })} />
    </View>
  );
}
