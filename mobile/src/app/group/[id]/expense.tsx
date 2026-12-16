import { router, useLocalSearchParams } from 'expo-router';
import { Check, ReceiptText } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { saveExpense } from '@/lib/actions';
import { allocate, meIn } from '@/lib/balances';
import { convert, currencyDecimals, formatRate, onRatesChange, ratesUpdatedAt } from '@/lib/currency';
import { showError } from '@/lib/errors';
import { cleanAmountInput, money, parseAmount, plain, shortDate } from '@/lib/format';
import { t as tt, useT, type TKey } from '@/lib/i18n';
import { uuid } from '@/lib/model';
import { computeSplit, guessCategory, toShares } from '@/lib/split';
import { useApp, useTrip } from '@/lib/store';
import { CATEGORY_META, radius, useTheme } from '@/lib/theme';
import { CATEGORIES, type Category, type Expense, type Member, type SplitMode, type Trip } from '@/lib/types';
import { CurrencyPicker, CurrencyPill } from '@/ui/CurrencyPicker';
import { DateField } from '@/ui/DateField';
import { Avatar, BottomBar, Button, Card, Chip, Divider, Empty, Field, Header, Row, Section, Segmented, Tap, Txt, haptic, NumberInput } from '@/ui/kit';

export default function ExpenseScreen() {
  const { id, eid } = useLocalSearchParams<{ id: string; eid?: string }>();
  const trip = useTrip(id);
  const { t } = useT();
  if (!trip) return <Empty emoji="🫥" title={t('error_not_found')} />;
  const existing = eid ? trip.expenses.find((e) => e.id === eid) : undefined;
  return <Editor trip={trip} existing={existing} />;
}

function Editor({ trip, existing }: { trip: Trip; existing?: Expense }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  // Re-render when fresh rates arrive so the preview uses them.
  const [, setRatesTick] = useState(0);
  useEffect(() => onRatesChange(() => setRatesTick((n) => n + 1)), []);
  const uid = useApp((s) => s.uid);
  const me = meIn(trip, uid);
  const members = trip.participants;
  const initialMode: SplitMode = existing?.splitMode && existing.splitMode !== 'items' ? existing.splitMode : existing && !existing.splitMode ? guessMode(existing) : 'equal';

  const [amountText, setAmountText] = useState(existing ? String(existing.amount) : '');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [currency, setCurrency] = useState(existing?.currencyCode || trip.baseCurrencyCode);
  const [pickCur, setPickCur] = useState(false);
  const [category, setCategory] = useState<Category>(existing?.category ?? 'Other');
  const [catTouched, setCatTouched] = useState(!!existing);
  const [date, setDate] = useState(existing?.date ?? new Date());
  const [payer, setPayer] = useState<string>(existing?.paidBy.id ?? me?.id ?? members[0]?.id);
  const [mode, setMode] = useState<SplitMode>(initialMode);
  const [selected, setSelected] = useState<string[]>(existing ? existing.shares.map((s) => s.user.id).filter((x) => members.some((m) => m.id === x)) : members.map((m) => m.id));
  const [inputs, setInputs] = useState<Record<string, string>>(() => initialInputs(existing, initialMode));
  const [note, setNote] = useState(existing?.note ?? '');
  const [busy, setBusy] = useState(false);
  const amountRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const base = trip.baseCurrencyCode;
  // Exchange rate: starts at the rate locked on the expense (or today's rate) and can be typed over.
  const lockedRate =
    existing && (existing.currencyCode || base) !== base && existing.convertedCurrencyCode === base && existing.convertedAmount && existing.amount
      ? existing.convertedAmount / existing.amount
      : null;
  const [rateText, setRateText] = useState(lockedRate ? formatRate(lockedRate) : '');
  const liveRate = convert(1, currency, base);
  const typedRate = parseAmount(rateText.replace(/[,٫]/g, '.'));
  const fx = typedRate > 0 ? typedRate : liveRate;

  const amount = parseAmount(amountText);
  const dec = currencyDecimals(currency);
  const ids = mode === 'equal' ? selected : members.map((m) => m.id).filter((x) => parseAmount(inputs[x] ?? '') > 0);
  const numericInputs = useMemo(() => Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, parseAmount(v)])), [inputs]);
  const split = computeSplit(mode, amount, ids, numericInputs, dec);
  const itemized = existing?.splitMode === 'items' && !!existing.items?.length;

  const onTitle = (v: string) => {
    setTitle(v);
    if (!catTouched) {
      const g = guessCategory(v);
      if (g) setCategory(g);
    }
  };

  const save = async () => {
    if (!amount) return amountRef.current?.focus();
    if (!title.trim()) return showErr('expense_need_title');
    if (!ids.length) return showErr('expense_need_people');
    if (!split.valid) return showErr('expense_split_mismatch');
    const payerM = members.find((m) => m.id === payer)!;
    const e: Expense = {
      id: existing?.id ?? uuid(),
      title: title.trim(),
      description: existing?.description && existing.description !== 'Payment' ? existing.description : '',
      amount,
      date,
      category,
      paidBy: payerM,
      shares: toShares(split.amounts, members, amount),
      currencyCode: currency,
      convertedAmount: currency !== base && typedRate > 0 ? amount * typedRate : null,
      convertedCurrencyCode: currency !== base && typedRate > 0 ? base : null,
      splitMode: mode,
      splitInputs: mode === 'equal' ? null : Object.fromEntries(ids.map((x) => [x, numericInputs[x]])),
      note: note.trim() || null,
      items: null,
    };
    setBusy(true);
    try {
      await saveExpense(trip.id, e);
      haptic.success();
      router.back();
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (mid: string) => {
    haptic.tap();
    setSelected((s) => (s.includes(mid) ? s.filter((x) => x !== mid) : [...s, mid]));
  };

  const status = (() => {
    if (!amount) return null;
    if (mode === 'equal') return selected.length ? t('split_each', { amount: money(amount / selected.length, currency) }) : null;
    if (mode === 'exact') return split.valid ? t('split_ok') : split.remainder > 0 ? t('split_remaining', { amount: money(split.remainder, currency) }) : t('split_over', { amount: money(-split.remainder, currency) });
    if (mode === 'percent') return split.valid ? t('split_ok') : split.remainder > 0 ? t('split_percent_left', { value: plain(split.remainder, 'USD') }) : t('split_percent_over', { value: plain(-split.remainder, 'USD') });
    return null;
  })();

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={existing ? t('expense_edit') : t('expense_new')} close />
      <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, paddingBottom: 140 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {/* amount */}
        <Card style={{ alignItems: 'center', paddingVertical: 22 }}>
          <Row gap={10}>
            <CurrencyPill code={currency} onPress={() => setPickCur(true)} />
          </Row>
          <NumberInput
            ref={amountRef}
            value={amountText}
            onChangeText={(v) => setAmountText(cleanAmountInput(v))}
            placeholder="0"
            placeholderTextColor={c.text3}
            
            autoFocus={!existing}
            accessibilityLabel={t('settle_amount')}
            style={{ fontSize: 52, fontWeight: '800', color: c.text, textAlign: 'center', minWidth: 160, marginTop: 6, fontVariant: ['tabular-nums'] }}
          />
          {currency !== base && (
            <Animated.View entering={FadeInDown.springify().damping(18)} style={{ alignItems: 'center', gap: 6, marginTop: 4 }}>
              <Row gap={6}>
                <Txt v="caption">{`1 ${currency} =`}</Txt>
                <NumberInput
                  value={rateText}
                  onChangeText={(v) => setRateText(cleanAmountInput(v))}
                  placeholder={formatRate(liveRate)}
                  placeholderTextColor={c.text2}
                  accessibilityLabel={t('fx_rate')}
                  style={{ minWidth: 84, height: 32, paddingHorizontal: 10, borderRadius: 10, backgroundColor: c.surface2, color: c.text, textAlign: 'center', fontWeight: '700', fontSize: 14 }}
                />
                <Txt v="caption">{base}</Txt>
              </Row>
              {amount > 0 && <Txt v="sub" color={c.text}>{`≈ ${money(amount * fx, base)}`}</Txt>}
              <Txt v="caption" color={c.text3}>
                {typedRate > 0 ? t('fx_custom') : ratesUpdatedAt() ? t('fx_live', { date: shortDate(new Date(ratesUpdatedAt()), lang) }) : t('fx_offline')}
              </Txt>
            </Animated.View>
          )}
        </Card>

        <Field containerStyle={{ marginTop: 14 }} placeholder={t('expense_title_placeholder')} value={title} onChangeText={onTitle} maxLength={80} returnKeyType="done" />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
          {CATEGORIES.map((cat) => (
            <Chip
              key={cat}
              label={`${CATEGORY_META[cat].emoji} ${t(`cat_${cat}` as TKey)}`}
              active={category === cat}
              onPress={() => {
                setCategory(cat);
                setCatTouched(true);
              }}
            />
          ))}
        </ScrollView>

        {itemized && (
          <Card style={{ marginTop: 14 }} onPress={() => router.replace(`/group/${trip.id}/receipt?eid=${existing!.id}`)}>
            <Row>
              <ReceiptText size={22} color={c.primary} />
              <Txt v="bodyStrong" style={{ flex: 1 }}>
                {t('expense_items')}: {existing!.items!.length}
              </Txt>
              <Txt v="sub" color={c.primary}>
                {t('edit')}
              </Txt>
            </Row>
          </Card>
        )}

        <Section title={t('expense_paid_by')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
            {members.map((m) => (
              <PersonPick key={m.id} m={m} label={m.id === me?.id ? t('you') : m.name} on={payer === m.id} onPress={() => setPayer(m.id)} />
            ))}
          </ScrollView>
        </Section>

        <Section title={t('expense_split')} right={status ? <Txt v="caption" color={split.valid ? c.green : c.amber}>{status}</Txt> : undefined}>
          <Segmented<SplitMode>
            value={mode}
            onChange={(v) => {
              setMode(v);
              setInputs(v === initialMode && existing ? initialInputs(existing, v) : defaultInputs(v, selected, amount, dec));
            }}
            options={[
              { value: 'equal', label: t('split_equal') },
              { value: 'exact', label: t('split_exact') },
              { value: 'percent', label: t('split_percent') },
              { value: 'shares', label: t('split_shares') },
            ]}
          />
          <Card padded={false} style={{ marginTop: 10 }}>
            {mode === 'equal' && (
              <Tap onPress={() => setSelected(selected.length === members.length ? [] : members.map((m) => m.id))} scale={0.99}>
                <Row style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                  <Txt v="sub" color={c.primary} style={{ flex: 1, fontWeight: '700' }}>
                    {t('split_select_all')}
                  </Txt>
                  <Check size={18} color={selected.length === members.length ? c.primary : c.text3} />
                </Row>
              </Tap>
            )}
            {members.map((m, i) => (
              <View key={m.id}>
                {(i > 0 || mode === 'equal') && <Divider inset={60} />}
                <Row style={{ paddingHorizontal: 16, paddingVertical: 10, minHeight: 58 }}>
                  <Avatar name={m.name} id={m.id} size={34} faded={!m.isClaimed} />
                  <Txt v="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                    {m.id === me?.id ? t('you') : m.name}
                  </Txt>
                  {mode === 'equal' ? (
                    <Tap onPress={() => toggle(m.id)} accessibilityRole="checkbox" accessibilityState={{ checked: selected.includes(m.id) }} hitSlop={10}>
                      <Row gap={10}>
                        {selected.includes(m.id) && amount > 0 && <Txt v="sub">{money(split.amounts[m.id] ?? 0, currency)}</Txt>}
                        <View
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 13,
                            borderWidth: 2,
                            borderColor: selected.includes(m.id) ? c.primary : c.line,
                            backgroundColor: selected.includes(m.id) ? c.primary : 'transparent',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {selected.includes(m.id) && <Check size={16} color="#fff" strokeWidth={3} />}
                        </View>
                      </Row>
                    </Tap>
                  ) : (
                    <Row gap={8}>
                      {mode !== 'exact' && amount > 0 && (split.amounts[m.id] ?? 0) > 0 && <Txt v="caption">{money(split.amounts[m.id], currency)}</Txt>}
                      <NumberInput
                        value={inputs[m.id] ?? ''}
                        onChangeText={(v) => setInputs((s) => ({ ...s, [m.id]: cleanAmountInput(v) }))}
                        placeholder="0"
                        placeholderTextColor={c.text3}
                        
                        style={{
                          width: 92,
                          height: 40,
                          borderRadius: radius.s,
                          backgroundColor: c.surface2,
                          color: c.text,
                          textAlign: 'center',
                          fontWeight: '700',
                          fontSize: 16,
                        }}
                      />
                      <Txt v="caption" style={{ width: 22 }}>
                        {mode === 'percent' ? '%' : mode === 'shares' ? '×' : ''}
                      </Txt>
                    </Row>
                  )}
                </Row>
              </View>
            ))}
          </Card>
        </Section>

        <Section title={t('expense_date')}>
          <DateField value={date} onChange={setDate} />
        </Section>

        <Section title={t('expense_note')}>
          <Field placeholder={t('expense_note_placeholder')} value={note} onChangeText={setNote} multiline maxLength={300} style={{ minHeight: 60 }} />
        </Section>
      </ScrollView>
      <BottomBar>
        <Button title={t('expense_save')} onPress={save} loading={busy} disabled={!amount || !title.trim()} />
      </BottomBar>
      <CurrencyPicker visible={pickCur} value={currency} onClose={() => setPickCur(false)} onPick={(code) => {
          setCurrency(code);
          setRateText('');
        }} recent={[trip.baseCurrencyCode, ...new Set(trip.expenses.map((e) => e.currencyCode || trip.baseCurrencyCode))]} />
    </View>
  );
}

function showErr(key: TKey) {
  haptic.warn();
  Alert.alert(tt(key));
}

function PersonPick({ m, label, on, onPress }: { m: Member; label: string; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Tap onPress={onPress} style={{ alignItems: 'center', width: 68, gap: 6 }} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <View style={{ padding: 3, borderRadius: 30, borderWidth: 2.5, borderColor: on ? c.primary : 'transparent' }}>
        <Avatar name={m.name} id={m.id} size={44} faded={!m.isClaimed} />
      </View>
      <Txt v="caption" numberOfLines={1} color={on ? c.primary : c.text2} style={{ fontWeight: on ? '800' : '500' }}>
        {label}
      </Txt>
    </Tap>
  );
}

function guessMode(e: Expense): SplitMode {
  if (e.shares.length < 2) return 'exact';
  const first = e.shares[0].amount;
  return e.shares.every((s) => Math.abs(s.amount - first) < 0.02) ? 'equal' : 'exact';
}

function initialInputs(e: Expense | undefined, mode: SplitMode): Record<string, string> {
  if (!e || mode === 'equal') return {};
  if (e.splitInputs) return Object.fromEntries(Object.entries(e.splitInputs).map(([k, v]) => [k, String(v)]));
  return Object.fromEntries(e.shares.map((s) => [s.user.id, String(s.amount)]));
}

function defaultInputs(mode: SplitMode, ids: string[], amount: number, dec: number): Record<string, string> {
  if (!ids.length) return {};
  if (mode === 'shares') return Object.fromEntries(ids.map((x) => [x, '1']));
  if (mode === 'percent') {
    const p = allocate(100, ids.map(() => 1), 2);
    return Object.fromEntries(ids.map((x, i) => [x, String(p[i])]));
  }
  if (mode === 'exact' && amount) {
    const a = allocate(amount, ids.map(() => 1), dec);
    return Object.fromEntries(ids.map((x, i) => [x, a[i].toFixed(dec)]));
  }
  return {};
}
