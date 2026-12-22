import { router, useLocalSearchParams } from 'expo-router';
import { ArrowDown } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Alert, ScrollView, TextInput, View } from 'react-native';

import { recordPayment } from '@/lib/actions';
import { meIn, simplifyDebts } from '@/lib/balances';
import { showError } from '@/lib/errors';
import { currencyDecimals } from '@/lib/currency';
import { cleanAmountInput, money, parseAmount } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { maybeAskForReview } from '@/lib/review';
import { useApp, useTrip } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import type { Member } from '@/lib/types';
import { CurrencyPicker, CurrencyPill } from '@/ui/CurrencyPicker';
import { Avatar, Button, Card, Chip, Empty, Header, Section, Tap, Txt, haptic, NumberInput } from '@/ui/kit';

export default function Settle() {
  const params = useLocalSearchParams<{ id: string; from?: string; to?: string; amount?: string }>();
  const trip = useTrip(params.id);
  const uid = useApp((s) => s.uid);
  const { c } = useTheme();
  const { t } = useT();
  const me = meIn(trip, uid);
  const baseDec = currencyDecimals(trip?.baseCurrencyCode ?? 'USD');
  const debts = useMemo(() => (trip ? simplifyDebts(trip) : []), [trip]);
  const firstDebt = debts.find((d) => d.from.id === me?.id) ?? debts.find((d) => d.to.id === me?.id) ?? debts[0];

  const [from, setFrom] = useState(params.from ?? firstDebt?.from.id ?? me?.id ?? '');
  const [to, setTo] = useState(params.to ?? firstDebt?.to.id ?? '');
  const [amountText, setAmountText] = useState(params.amount ?? (firstDebt && !params.from ? firstDebt.amount.toFixed(baseDec) : ''));
  const [currency, setCurrency] = useState(trip?.baseCurrencyCode ?? 'USD');
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!trip) return <Empty emoji="🫥" title={t('error_not_found')} />;
  const people = trip.participants;
  const label = (m: Member) => (m.id === me?.id ? t('you') : m.name);
  const amount = parseAmount(amountText, currencyDecimals(currency));

  const save = async () => {
    const a = people.find((p) => p.id === from);
    const b = people.find((p) => p.id === to);
    if (!a || !b || a.id === b.id) return Alert.alert(t('settle_same_person'));
    if (!amount) return;
    setBusy(true);
    try {
      await recordPayment(trip.id, a, b, amount, currency, t('settle_payment_title'));
      haptic.success();
      router.back();
      void maybeAskForReview();
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  };

  const PersonRow = ({ value, onChange, exclude }: { value: string; onChange: (id: string) => void; exclude?: string }) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
      {people
        .filter((p) => p.id !== exclude)
        .map((p) => {
          const on = p.id === value;
          return (
            <Tap key={p.id} onPress={() => onChange(p.id)} style={{ alignItems: 'center', width: 68, gap: 6 }}>
              <View style={{ padding: 3, borderRadius: 30, borderWidth: 2.5, borderColor: on ? c.primary : 'transparent' }}>
                <Avatar name={p.name} id={p.id} size={44} faded={!p.isClaimed} />
              </View>
              <Txt v="caption" numberOfLines={1} color={on ? c.primary : c.text2} style={{ fontWeight: on ? '800' : '500' }}>
                {label(p)}
              </Txt>
            </Tap>
          );
        })}
    </ScrollView>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('settle_title')} close />
      <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {debts.length > 0 && (
          <View>
            <Txt v="label" style={{ marginBottom: 10, marginStart: 4 }}>
              {t('settle_suggested')}
            </Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
              {debts.map((d) => (
                <Chip
                  key={d.from.id + d.to.id}
                  label={`${label(d.from)} → ${label(d.to)} · ${money(d.amount, trip.baseCurrencyCode)}`}
                  active={from === d.from.id && to === d.to.id}
                  onPress={() => {
                    setFrom(d.from.id);
                    setTo(d.to.id);
                    setCurrency(trip.baseCurrencyCode);
                    setAmountText(d.amount.toFixed(baseDec));
                  }}
                />
              ))}
            </ScrollView>
          </View>
        )}

        <Section title={t('settle_from')}>
          <PersonRow value={from} onChange={setFrom} />
        </Section>
        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <ArrowDown size={18} color={c.primary} />
          </View>
        </View>
        <Section title={t('settle_to')} style={{ marginTop: 4 }}>
          <PersonRow value={to} onChange={setTo} exclude={from} />
        </Section>

        <Card style={{ alignItems: 'center', marginTop: 22, paddingVertical: 20 }}>
          <CurrencyPill code={currency} onPress={() => setPick(true)} />
          <NumberInput
            value={amountText}
            onChangeText={(v) => setAmountText(cleanAmountInput(v))}
            placeholder="0"
            placeholderTextColor={c.text3}
            
            style={{ fontSize: 48, fontWeight: '800', color: c.green, textAlign: 'center', minWidth: 160, marginTop: 6 }}
          />
        </Card>
        <Txt v="caption" center style={{ marginTop: 12, marginHorizontal: 20 }}>
          {t('settle_note')}
        </Txt>
        <Button title={t('settle_save')} onPress={save} loading={busy} disabled={!amount || !from || !to || from === to} style={{ marginTop: 20 }} />
      </ScrollView>
      <CurrencyPicker visible={pick} value={currency} onClose={() => setPick(false)} onPick={setCurrency} recent={[trip.baseCurrencyCode]} />
    </View>
  );
}

