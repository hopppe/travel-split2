import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, Camera, CheckCircle2, ImageIcon, PenLine, Plus, Trash2, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import DocumentScanner from 'react-native-document-scanner-plugin';
import { recognize } from 'receipt-ocr';

import { saveExpense } from '@/lib/actions';
import { meIn } from '@/lib/balances';
import { currencyDecimals } from '@/lib/currency';
import { showError } from '@/lib/errors';
import { money, parseAmount } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { uuid } from '@/lib/model';
import { parseFromLines } from '@/lib/receipt/parse';
import { guessCategory, itemizedSplit, toShares } from '@/lib/split';
import { useApp, useTrip } from '@/lib/store';
import { radius, useTheme } from '@/lib/theme';
import type { Expense, ReceiptItem, Trip } from '@/lib/types';
import { CurrencyPicker, CurrencyPill } from '@/ui/CurrencyPicker';
import { DateField } from '@/ui/DateField';
import { Avatar, Button, Card, Divider, Empty, Field, Header, IconButton, Row, Section, Tap, Txt, haptic } from '@/ui/kit';

type Stage = 'pick' | 'reading' | 'review';

export default function ReceiptScreen() {
  const { id, eid } = useLocalSearchParams<{ id: string; eid?: string }>();
  const trip = useTrip(id);
  const { t } = useT();
  if (!trip) return <Empty emoji="🫥" title={t('error_not_found')} />;
  const existing = eid ? trip.expenses.find((e) => e.id === eid) : undefined;
  return <Receipt trip={trip} existing={existing} />;
}

interface Draft {
  title: string;
  currency: string;
  date: Date;
  items: ReceiptItem[];
  tax: string;
  tip: string;
  discount: string;
  printedTotal: number | null;
  image: string | null;
}

function Receipt({ trip, existing }: { trip: Trip; existing?: Expense }) {
  const { c } = useTheme();
  const { t } = useT();
  const uid = useApp((s) => s.uid);
  const me = meIn(trip, uid);
  const [stage, setStage] = useState<Stage>(existing ? 'review' : 'pick');
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => ({
    title: existing?.title ?? '',
    currency: existing?.currencyCode || trip.baseCurrencyCode,
    date: existing?.date ?? new Date(),
    items: existing?.items ?? [],
    tax: existing?.tax ? String(existing.tax) : '',
    tip: existing?.tip ? String(existing.tip) : '',
    discount: '',
    printedTotal: existing ? existing.amount : null,
    image: null,
  }));
  const [payer, setPayer] = useState(existing?.paidBy.id ?? me?.id ?? trip.participants[0].id);
  const [pickCur, setPickCur] = useState(false);
  const [busy, setBusy] = useState(false);

  const read = async (uri: string) => {
    setStage('reading');
    setFailed(false);
    try {
      const res = await recognize(uri);
      const parsed = parseFromLines(res.lines);
      const items: ReceiptItem[] = parsed.items.map((i) => ({ id: uuid(), name: i.name, price: i.price, qty: i.qty, assignees: [] }));
      if (!items.length) setFailed(true);
      setDraft((d) => ({
        ...d,
        image: uri,
        title: parsed.merchant ? titleCase(parsed.merchant) : d.title,
        currency: parsed.currency ?? d.currency,
        date: parsed.date ?? d.date,
        items: items.length ? items : [{ id: uuid(), name: '', price: 0, qty: 1, assignees: [] }],
        tax: parsed.tax ? String(parsed.tax) : '',
        tip: parsed.tip ? String(parsed.tip) : '',
        discount: parsed.discount ? String(parsed.discount) : '',
        printedTotal: parsed.total,
      }));
      haptic.success();
    } catch (e) {
      console.warn('[receipt] OCR failed', e);
      setFailed(true);
      setDraft((d) => ({ ...d, image: uri, items: d.items.length ? d.items : [{ id: uuid(), name: '', price: 0, qty: 1, assignees: [] }] }));
    }
    setStage('review');
  };

  const scan = async () => {
    try {
      const r = await DocumentScanner.scanDocument({ maxNumDocuments: 1, croppedImageQuality: 90 });
      const img = r?.scannedImages?.[0];
      if (img) await read(img);
    } catch (e) {
      console.warn('[receipt] scanner failed, falling back to camera', e);
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
      const r = await ImagePicker.launchCameraAsync({ quality: 0.9 });
      if (!r.canceled && r.assets[0]) await read(r.assets[0].uri);
    }
  };

  const library = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (!r.canceled && r.assets[0]) await read(r.assets[0].uri);
  };

  const manual = () => {
    setDraft((d) => ({ ...d, items: [{ id: uuid(), name: '', price: 0, qty: 1, assignees: [] }] }));
    setStage('review');
  };

  if (stage === 'pick')
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={t('receipt_title')} close />
        <View style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 14 }}>
          <View style={{ alignItems: 'center', marginBottom: 20, gap: 10 }}>
            <View style={{ width: 96, height: 96, borderRadius: 30, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Txt style={{ fontSize: 48 }}>🧾</Txt>
            </View>
            <Txt v="h2" center>
              {t('receipt_title')}
            </Txt>
            <Txt v="sub" center style={{ maxWidth: 280 }}>
              {t('receipt_sub')}
            </Txt>
          </View>
          <Button title={t('receipt_scan')} icon={<Camera size={20} color="#fff" />} onPress={scan} />
          <Button title={t('receipt_library')} kind="secondary" icon={<ImageIcon size={20} color={c.primary} />} onPress={library} />
          <Button title={t('receipt_manual')} kind="ghost" icon={<PenLine size={18} color={c.primary} />} onPress={manual} />
        </View>
      </View>
    );

  if (stage === 'reading')
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <ActivityIndicator size="large" color={c.primary} />
        <Txt v="bodyStrong">{t('receipt_reading')}</Txt>
      </View>
    );

  return (
    <Review
      trip={trip}
      meId={me?.id}
      draft={draft}
      setDraft={setDraft}
      failed={failed}
      payer={payer}
      setPayer={setPayer}
      busy={busy}
      onPickCurrency={() => setPickCur(true)}
      onSave={async () => {
        const dec = currencyDecimals(draft.currency);
        const items = draft.items.filter((i) => i.name.trim() || i.price > 0).map((i) => ({ ...i, name: i.name.trim() || t('receipt_item_name') }));
        const extras = { tax: parseAmount(draft.tax), tip: parseAmount(draft.tip), discount: parseAmount(draft.discount) };
        const r = itemizedSplit(items, trip.participants.map((p) => p.id), extras, dec);
        if (!items.length || r.total <= 0) return Alert.alert(t('expense_need_amount'));
        const title = draft.title.trim() || t('scan_receipt');
        const e: Expense = {
          id: existing?.id ?? uuid(),
          title,
          description: '',
          amount: r.total,
          date: draft.date,
          category: existing?.category ?? guessCategory(title) ?? 'Food',
          paidBy: trip.participants.find((p) => p.id === payer)!,
          shares: toShares(r.amounts, trip.participants, r.total),
          currencyCode: draft.currency,
          splitMode: 'items',
          items,
          tax: extras.tax || null,
          tip: extras.tip || null,
          note: existing?.note ?? null,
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
      }}
      pickerEl={<CurrencyPicker visible={pickCur} value={draft.currency} onClose={() => setPickCur(false)} onPick={(code) => setDraft((d) => ({ ...d, currency: code }))} recent={[trip.baseCurrencyCode]} />}
    />
  );
}

function Review({
  trip,
  meId,
  draft,
  setDraft,
  failed,
  payer,
  setPayer,
  busy,
  onSave,
  onPickCurrency,
  pickerEl,
}: {
  trip: Trip;
  meId?: string;
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
  failed: boolean;
  payer: string;
  setPayer: (id: string) => void;
  busy: boolean;
  onSave: () => void;
  onPickCurrency: () => void;
  pickerEl: React.ReactNode;
}) {
  const { c } = useTheme();
  const { t } = useT();
  const people = trip.participants;
  const cur = draft.currency;
  const dec = currencyDecimals(cur);
  const extras = { tax: parseAmount(draft.tax), tip: parseAmount(draft.tip), discount: parseAmount(draft.discount) };
  const result = useMemo(() => itemizedSplit(draft.items, people.map((p) => p.id), extras, dec), [draft.items, people, extras.tax, extras.tip, extras.discount, dec]); // eslint-disable-line react-hooks/exhaustive-deps
  const matches = draft.printedTotal !== null && Math.abs(result.total - draft.printedTotal) < 0.02;
  const label = (id: string) => (id === meId ? t('you') : (people.find((p) => p.id === id)?.name ?? ''));

  const updateItem = (id: string, patch: Partial<ReceiptItem>) => setDraft((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const toggle = (itemId: string, pid: string) => {
    haptic.tap();
    setDraft((d) => ({
      ...d,
      items: d.items.map((i) => (i.id === itemId ? { ...i, assignees: i.assignees.includes(pid) ? i.assignees.filter((x) => x !== pid) : [...i.assignees, pid] } : i)),
    }));
  };
  const assignAll = (pid: string) => setDraft((d) => ({ ...d, items: d.items.map((i) => ({ ...i, assignees: [pid] })) }));

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title={t('receipt_review')} close />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {failed && (
          <Card style={{ backgroundColor: c.redSoft, marginBottom: 12 }}>
            <Row>
              <AlertTriangle size={20} color={c.red} />
              <Txt v="sub" color={c.red} style={{ flex: 1 }}>
                {t('receipt_failed')}
              </Txt>
            </Row>
          </Card>
        )}
        <Row gap={12}>
          {draft.image && <Image source={{ uri: draft.image }} style={{ width: 56, height: 72, borderRadius: 10, backgroundColor: c.surface2 }} contentFit="cover" accessibilityLabel={t('receipt_photo')} />}
          <Field containerStyle={{ flex: 1 }} placeholder={t('expense_title_placeholder')} value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} maxLength={80} />
          <CurrencyPill code={cur} onPress={onPickCurrency} />
        </Row>
        <View style={{ marginTop: 12 }}>
          <DateField value={draft.date} onChange={(d) => setDraft((x) => ({ ...x, date: d }))} />
        </View>

        <Section
          title={draft.items.length ? t('receipt_found', { count: draft.items.length }) : t('expense_items')}
          right={
            <Tap onPress={() => setDraft((d) => ({ ...d, items: [...d.items, { id: uuid(), name: '', price: 0, qty: 1, assignees: [] }] }))}>
              <Row gap={4}>
                <Plus size={16} color={c.primary} />
                <Txt v="sub" color={c.primary} style={{ fontWeight: '700' }}>
                  {t('receipt_add_item')}
                </Txt>
              </Row>
            </Tap>
          }
        >
          <Txt v="caption" style={{ marginBottom: 10, marginHorizontal: 4 }}>
            {t('receipt_tap_people')}
          </Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16, marginBottom: 10 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
            {people.map((p) => (
              <Tap key={p.id} onPress={() => assignAll(p.id)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: c.surface, justifyContent: 'center' }}>
                <Txt v="caption" color={c.text}>
                  {t('receipt_assign_all', { name: label(p.id) })}
                </Txt>
              </Tap>
            ))}
          </ScrollView>
          <View style={{ gap: 10 }}>
            {draft.items.map((it) => (
              <Card key={it.id} style={{ padding: 12 }}>
                <Row gap={8}>
                  <TextInput
                    value={it.name}
                    onChangeText={(v) => updateItem(it.id, { name: v })}
                    placeholder={t('receipt_item_name')}
                    placeholderTextColor={c.text3}
                    style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600', paddingVertical: 6 }}
                  />
                  {it.qty > 1 && <Txt v="caption">×{it.qty}</Txt>}
                  <PriceInput value={it.price} onChange={(v) => updateItem(it.id, { price: v })} />
                  <IconButton label={t('delete')} tone="clear" size={30} icon={<Trash2 size={16} color={c.text3} />} onPress={() => setDraft((d) => ({ ...d, items: d.items.filter((x) => x.id !== it.id) }))} />
                </Row>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingTop: 8 }}>
                  {it.assignees.length === 0 && (
                    <View style={{ height: 34, paddingHorizontal: 10, borderRadius: 17, backgroundColor: c.primarySoft, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Users size={14} color={c.primary} />
                      <Txt v="caption" color={c.primary} style={{ fontWeight: '700' }}>
                        {t('receipt_everyone')}
                      </Txt>
                    </View>
                  )}
                  {people.map((p) => {
                    const on = it.assignees.includes(p.id);
                    return (
                      <Tap key={p.id} onPress={() => toggle(it.id, p.id)} accessibilityLabel={label(p.id)} accessibilityState={{ selected: on }} style={{ opacity: on || it.assignees.length === 0 ? 1 : 0.35 }}>
                        <View style={{ borderRadius: 19, borderWidth: 2, borderColor: on ? c.primary : 'transparent', padding: 1 }}>
                          <Avatar name={p.name} id={p.id} size={30} faded={!p.isClaimed && !on} />
                        </View>
                      </Tap>
                    );
                  })}
                </ScrollView>
              </Card>
            ))}
          </View>
        </Section>

        <Section>
          <Card style={{ gap: 12 }}>
            <SumRow label={t('receipt_subtotal')} value={money(result.itemsTotal, cur)} />
            <ExtraRow label={t('receipt_tax')} value={draft.tax} onChange={(v) => setDraft((d) => ({ ...d, tax: v }))} />
            <ExtraRow label={t('receipt_tip')} value={draft.tip} onChange={(v) => setDraft((d) => ({ ...d, tip: v }))} />
            <ExtraRow label={t('receipt_discount')} value={draft.discount} onChange={(v) => setDraft((d) => ({ ...d, discount: v }))} />
            <Divider />
            <Row>
              <Txt v="h3" style={{ flex: 1 }}>
                {t('receipt_total')}
              </Txt>
              <Txt v="h2">{money(result.total, cur)}</Txt>
            </Row>
            {draft.printedTotal !== null && (
              <Row gap={6}>
                {matches ? <CheckCircle2 size={16} color={c.green} /> : <AlertTriangle size={16} color={c.amber} />}
                <Txt v="caption" color={matches ? c.green : c.amber} style={{ flex: 1 }}>
                  {matches ? t('receipt_matches') : `${t('receipt_printed_total', { amount: money(draft.printedTotal, cur) })}. ${t('receipt_mismatch', { amount: money(result.itemsTotal, cur) })}`}
                </Txt>
              </Row>
            )}
          </Card>
        </Section>

        <Section title={t('receipt_per_person')}>
          <Card padded={false}>
            {people
              .filter((p) => (result.amounts[p.id] ?? 0) > 0)
              .map((p, i) => (
                <View key={p.id}>
                  {i > 0 && <Divider inset={60} />}
                  <Row style={{ padding: 12, paddingHorizontal: 16 }}>
                    <Avatar name={p.name} id={p.id} size={32} faded={!p.isClaimed} />
                    <Txt v="bodyStrong" style={{ flex: 1 }}>
                      {label(p.id)}
                    </Txt>
                    <Txt v="mono">{money(result.amounts[p.id], cur)}</Txt>
                  </Row>
                </View>
              ))}
          </Card>
        </Section>

        <Section title={t('expense_paid_by')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
            {people.map((p) => {
              const on = p.id === payer;
              return (
                <Tap key={p.id} onPress={() => setPayer(p.id)} style={{ alignItems: 'center', width: 68, gap: 6 }}>
                  <View style={{ padding: 3, borderRadius: 30, borderWidth: 2.5, borderColor: on ? c.primary : 'transparent' }}>
                    <Avatar name={p.name} id={p.id} size={44} faded={!p.isClaimed} />
                  </View>
                  <Txt v="caption" numberOfLines={1} color={on ? c.primary : c.text2} style={{ fontWeight: on ? '800' : '500' }}>
                    {label(p.id)}
                  </Txt>
                </Tap>
              );
            })}
          </ScrollView>
        </Section>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: 30, backgroundColor: c.bg }}>
        <Button title={`${t('receipt_continue')} · ${money(result.total, cur)}`} onPress={onSave} loading={busy} disabled={result.total <= 0} />
      </View>
      {pickerEl}
    </KeyboardAvoidingView>
  );
}

function PriceInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const [text, setText] = useState(value ? String(value) : '');
  return (
    <TextInput
      value={text}
      onChangeText={(v) => {
        setText(v);
        onChange(parseAmount(v));
      }}
      placeholder="0.00"
      placeholderTextColor={c.text3}
      keyboardType="decimal-pad"
      style={{ width: 86, height: 38, borderRadius: radius.s, backgroundColor: c.surface2, color: c.text, textAlign: 'center', fontWeight: '700', fontSize: 15 }}
    />
  );
}

function SumRow({ label, value }: { label: string; value: string }) {
  return (
    <Row>
      <Txt v="sub" style={{ flex: 1 }}>
        {label}
      </Txt>
      <Txt v="bodyStrong">{value}</Txt>
    </Row>
  );
}

function ExtraRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { c } = useTheme();
  return (
    <Row>
      <Txt v="sub" style={{ flex: 1 }}>
        {label}
      </Txt>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="0.00"
        placeholderTextColor={c.text3}
        keyboardType="decimal-pad"
        style={{ width: 96, height: 38, borderRadius: radius.s, backgroundColor: c.surface2, color: c.text, textAlign: 'center', fontWeight: '700', fontSize: 15 }}
      />
    </Row>
  );
}

function titleCase(s: string) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
}
