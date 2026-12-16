import { File, Paths } from 'expo-file-system';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { FileSpreadsheet, LogOut, Trash2, Users } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { deleteGroup, leaveGroup, tripCsv, updateGroup } from '@/lib/actions';
import { meIn } from '@/lib/balances';
import { currencyInfo } from '@/lib/currency';
import { confirm, showError } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import { useApp, useTrip } from '@/lib/store';
import { GROUP_EMOJI, useTheme } from '@/lib/theme';
import { CurrencyPicker } from '@/ui/CurrencyPicker';
import { Card, Divider, Empty, Field, Header, ListRow, Row, Screen, Section, Tap, Txt, haptic } from '@/ui/kit';
import { goHome } from '@/lib/nav';

export default function EditGroup() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const uid = useApp((s) => s.uid);
  const { c } = useTheme();
  const { t } = useT();
  const [name, setName] = useState(trip?.name ?? '');
  const [pick, setPick] = useState(false);
  if (!trip) return <Empty emoji="🫥" title={t('error_not_found')} />;
  const me = meIn(trip, uid);
  const realMembers = trip.participants.filter((p) => p.isClaimed).length;
  const canDelete = trip.createdBy === uid || realMembers <= 1 || !trip.createdBy;

  const saveName = () => {
    if (name.trim() && name.trim() !== trip.name) updateGroup(trip.id, { name: name.trim() }).catch(showError);
  };

  const changeCurrency = (code: string) => {
    if (code === trip.baseCurrencyCode) return;
    confirm(t('group_currency_change'), t('group_currency_change_body', { code }), t('save'), () => updateGroup(trip.id, { baseCurrencyCode: code }).catch(showError), false);
  };

  const exportCsv = async () => {
    try {
      const safe = trip.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'group';
      const f = new File(Paths.cache, `${safe}.csv`);
      if (f.exists) f.delete();
      f.create();
      f.write('﻿' + tripCsv(trip));
      await Sharing.shareAsync(f.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: trip.name });
    } catch (e) {
      showError(e);
    }
  };

  const leave = () =>
    confirm(t('group_leave_confirm'), t('group_leave_body'), t('group_leave'), async () => {
      try {
        await leaveGroup(trip.id);
        haptic.success();
        goHome();
      } catch (e) {
        showError(e);
      }
    });

  const del = () =>
    confirm(t('group_delete_confirm'), t('group_delete_body'), t('delete'), async () => {
      try {
        await deleteGroup(trip.id);
        haptic.success();
        goHome();
      } catch (e) {
        showError(e);
      }
    });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('group_settings')} />
      <Screen>
        <Field label={t('group_name')} value={name} onChangeText={setName} onBlur={saveName} onSubmitEditing={saveName} returnKeyType="done" maxLength={50} />

        <Section title={t('group_icon')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {GROUP_EMOJI.map((e) => (
              <Tap
                key={e}
                onPress={() => updateGroup(trip.id, { emoji: e }).catch(showError)}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: e === trip.emoji ? c.primarySoft : c.surface,
                  borderWidth: 2,
                  borderColor: e === trip.emoji ? c.primary : 'transparent',
                }}
              >
                <Txt style={{ fontSize: 24 }}>{e}</Txt>
              </Tap>
            ))}
          </View>
        </Section>

        <Section title={t('group_currency')}>
          <Card onPress={() => setPick(true)}>
            <Row>
              <Txt v="h3" style={{ width: 54 }}>
                {trip.baseCurrencyCode}
              </Txt>
              <Txt v="body" color={c.text2} style={{ flex: 1 }}>
                {currencyInfo(trip.baseCurrencyCode).name}
              </Txt>
              <Txt v="sub" color={c.primary}>
                {t('edit')}
              </Txt>
            </Row>
          </Card>
        </Section>

        <Section>
          <Card padded={false}>
            <ListRow title={t('members_title')} left={<Users size={20} color={c.primary} />} onPress={() => router.push(`/group/${trip.id}/members`)} />
            <Divider inset={52} />
            <ListRow title={t('group_export')} left={<FileSpreadsheet size={20} color={c.primary} />} onPress={exportCsv} />
          </Card>
        </Section>

        <Section>
          <Card padded={false}>
            {me && <ListRow title={t('group_leave')} danger left={<LogOut size={20} color={c.red} />} onPress={leave} chevron={false} />}
            {me && canDelete && <Divider inset={52} />}
            {canDelete && <ListRow title={t('group_delete')} danger left={<Trash2 size={20} color={c.red} />} onPress={del} chevron={false} />}
          </Card>
        </Section>
      </Screen>
      <CurrencyPicker title={t('group_currency')} visible={pick} value={trip.baseCurrencyCode} onClose={() => setPick(false)} onPick={changeCurrency} />
    </View>
  );
}

