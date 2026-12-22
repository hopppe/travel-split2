import { router, useLocalSearchParams } from 'expo-router';
import { Plus, UserPlus } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, TextInput, View } from 'react-native';

import { addPlaceholder, removeMember, renameMember } from '@/lib/actions';
import { balances, meIn } from '@/lib/balances';
import { isSettled } from '@/lib/currency';
import { confirm, showError } from '@/lib/errors';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useApp, useTrip } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import type { Member } from '@/lib/types';
import { NamePrompt } from '@/ui/NamePrompt';
import { Avatar, Button, Card, Divider, Empty, Field, Header, IconButton, ListRow, Row, Screen, Section, Txt, haptic } from '@/ui/kit';

export default function Members() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const uid = useApp((s) => s.uid);
  const { c } = useTheme();
  const { t } = useT();
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<Member | null>(null);
  const nameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const bal = useMemo(() => (trip ? balances(trip) : {}), [trip]);
  if (!trip) return <Empty emoji="🫥" title={t('error_not_found')} />;
  const me = meIn(trip, uid);

  const add = async () => {
    if (!name.trim()) return;
    try {
      await addPlaceholder(trip.id, name);
      haptic.success();
      setName('');
      nameRef.current?.clear();
    } catch (e) {
      showError(e);
    }
  };

  const actions = (m: Member) => {
    if (m.id === me?.id) return;
    const remove = () =>
      confirm(t('members_remove_confirm', { name: m.name }), '', t('members_remove'), () => removeMember(trip.id, m.id).catch(showError));
    const opts = [...(!m.isClaimed ? [{ label: t('members_rename'), run: () => setRenaming(m) }] : []), { label: t('members_remove'), run: remove, danger: true }];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: m.name, options: [...opts.map((o) => o.label), t('cancel')], cancelButtonIndex: opts.length, destructiveButtonIndex: opts.findIndex((o) => o.danger) },
        (i) => opts[i]?.run(),
      );
    } else {
      Alert.alert(m.name, undefined, [...opts.map((o) => ({ text: o.label, onPress: o.run, style: o.danger ? ('destructive' as const) : ('default' as const) })), { text: t('cancel'), style: 'cancel' as const }]);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('members_title')} right={<IconButton label={t('invite')} icon={<UserPlus size={20} color={c.primary} />} onPress={() => router.push(`/group/${trip.id}/invite`)} />} />
      <Screen>
        <Card padded={false}>
          {trip.participants.map((m, i) => {
            const v = bal[m.id] ?? 0;
            return (
              <View key={m.id}>
                {i > 0 && <Divider inset={68} />}
                <ListRow
                  title={m.id === me?.id ? `${m.name} (${t('you')})` : m.name}
                  subtitle={m.isClaimed ? t('members_joined') : t('members_not_joined')}
                  left={<Avatar name={m.name} id={m.id} size={40} faded={!m.isClaimed} />}
                  right={
                    !isSettled(v, trip.baseCurrencyCode) ? (
                      <Txt v="sub" color={v > 0 ? c.green : c.red} style={{ fontWeight: '700' }}>
                        {money(v, trip.baseCurrencyCode, { sign: true })}
                      </Txt>
                    ) : undefined
                  }
                  onPress={m.id === me?.id ? undefined : () => actions(m)}
                  chevron={false}
                />
              </View>
            );
          })}
        </Card>

        <Section title={t('members_add')}>
          <Row gap={8}>
            <Field ref={nameRef} containerStyle={{ flex: 1 }} placeholder={t('members_add_placeholder')} value={name} onChangeText={setName} onSubmitEditing={add} autoCapitalize="words" maxLength={40} />
            <IconButton label={t('add')} tone="primary" size={52} icon={<Plus size={22} color="#fff" />} onPress={add} />
          </Row>
          <Txt v="caption" style={{ marginTop: 10, marginHorizontal: 4 }}>
            {t('members_invite_hint')}
          </Txt>
        </Section>
        <Button style={{ marginTop: 20 }} kind="secondary" title={t('invite_share')} icon={<UserPlus size={18} color={c.primary} />} onPress={() => router.push(`/group/${trip.id}/invite`)} />
      </Screen>
      {renaming && (
        <NamePrompt
          title={t('members_rename')}
          initial={renaming.name}
          onClose={() => setRenaming(null)}
          onSave={(v) => {
            setRenaming(null);
            if (v !== renaming.name) renameMember(trip.id, renaming.id, v).catch(showError);
          }}
        />
      )}
    </View>
  );
}
