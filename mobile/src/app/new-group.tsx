import { router } from 'expo-router';
import { Plus, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';

import { createGroup } from '@/lib/actions';
import { currencyInfo } from '@/lib/currency';
import { showError } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import { useApp } from '@/lib/store';
import { GROUP_EMOJI, useTheme } from '@/lib/theme';
import { CurrencyPicker } from '@/ui/CurrencyPicker';
import { Avatar, Button, Card, Field, Header, IconButton, Row, Section, Tap, Txt, haptic } from '@/ui/kit';

export default function NewGroup() {
  const { c } = useTheme();
  const { t } = useT();
  const defaultCurrency = useApp((s) => s.settings.defaultCurrency);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(GROUP_EMOJI[0]);
  const [currency, setCurrency] = useState(defaultCurrency);
  const [pick, setPick] = useState(false);
  const [person, setPerson] = useState('');
  const personRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [people, setPeople] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const addPerson = (text?: string) => {
    const n = (text ?? person).trim();
    if (!n) return;
    haptic.light();
    setPeople((p) => [...p, n]);
    setPerson('');
    // Clear the native field right away too; the state update alone can land after the next keystroke.
    personRef.current?.clear();
  };

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const others = person.trim() ? [...people, person.trim()] : people;
      const id = await createGroup({ name, emoji, currency, others });
      haptic.success();
      router.dismiss();
      router.push(`/group/${id}`);
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('new_group_title')} close />
      <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Row gap={12} style={{ alignItems: 'flex-end' }}>
          <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Txt style={{ fontSize: 34 }}>{emoji}</Txt>
          </View>
          <Field
            containerStyle={{ flex: 1 }}
            label={t('group_name')}
            placeholder={t('group_name_placeholder')}
            value={name}
            onChangeText={setName}
            autoFocus
            maxLength={50}
            returnKeyType="next"
          />
        </Row>

        <Section title={t('group_icon')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {GROUP_EMOJI.map((e) => (
              <Tap
                key={e}
                onPress={() => setEmoji(e)}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: e === emoji ? c.primarySoft : c.surface,
                  borderWidth: 2,
                  borderColor: e === emoji ? c.primary : 'transparent',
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
                {currency}
              </Txt>
              <Txt v="body" color={c.text2} style={{ flex: 1 }}>
                {currencyInfo(currency).name}
              </Txt>
              <Txt v="sub" color={c.primary}>
                {t('edit')}
              </Txt>
            </Row>
          </Card>
        </Section>

        <Section title={t('group_add_people')}>
          <Txt v="sub" style={{ marginBottom: 10, marginHorizontal: 4 }}>
            {t('group_add_people_hint')}
          </Txt>
          <Row gap={8}>
            <Field
              ref={personRef}
              containerStyle={{ flex: 1 }}
              placeholder={t('group_person_placeholder')}
              value={person}
              onChangeText={setPerson}
              onSubmitEditing={(e) => addPerson(e.nativeEvent.text)}
              returnKeyType="done"
              submitBehavior="submit"
              autoCapitalize="words"
              maxLength={40}
            />
            <IconButton label={t('add')} tone="primary" size={52} icon={<Plus size={22} color="#fff" />} onPress={() => addPerson()} />
          </Row>
          <View style={{ gap: 8, marginTop: 10 }}>
            {people.map((p, i) => (
              <Card key={`${p}-${i}`} style={{ paddingVertical: 10 }}>
                <Row>
                  <Avatar name={p} id={p + i} size={34} />
                  <Txt v="bodyStrong" style={{ flex: 1 }}>
                    {p}
                  </Txt>
                  <IconButton label={t('delete')} tone="clear" size={32} icon={<X size={18} color={c.text3} />} onPress={() => setPeople((x) => x.filter((_, k) => k !== i))} />
                </Row>
              </Card>
            ))}
          </View>
        </Section>

        <Button title={t('group_create')} onPress={create} disabled={!name.trim()} loading={busy} style={{ marginTop: 28 }} />
      </ScrollView>
      <CurrencyPicker title={t('group_currency')} visible={pick} value={currency} onClose={() => setPick(false)} onPick={setCurrency} recent={['USD', 'EUR', 'SAR', 'GBP', 'AED']} />
    </View>
  );
}
