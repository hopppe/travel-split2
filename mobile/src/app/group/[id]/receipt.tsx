import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, Camera, Check, CheckCircle2, ImageIcon, PenLine, Plus, Trash2, Users, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, TextInput, View } from 'react-native';
import DocumentScanner from 'react-native-document-scanner-plugin';
import Animated, { FadeIn, FadeOut, LinearTransition, SlideInLeft, SlideInRight, ZoomIn, ZoomOut } from 'react-native-reanimated';
import { recognize } from 'receipt-ocr';

import { saveExpense } from '@/lib/actions';
import { allocate, meIn } from '@/lib/balances';
import { currencyDecimals } from '@/lib/currency';
import { confirm, showError } from '@/lib/errors';
import { cleanAmountInput, money, parseAmount } from '@/lib/format';
import { t as tr, useT } from '@/lib/i18n';
import { uuid } from '@/lib/model';
import { parseFromLines } from '@/lib/receipt/parse';
import { guessCategory, itemizedSplit, toShares } from '@/lib/split';
import { useApp, useTrip } from '@/lib/store';
import { radius, useTheme } from '@/lib/theme';
import type { Expense, ReceiptItem, Trip } from '@/lib/types';
import { CurrencyPicker, CurrencyPill } from '@/ui/CurrencyPicker';
import { DateField } from '@/ui/DateField';
import { AmountText, Avatar, AvatarStack, BottomBar, Button, Card, Divider, Empty, Field, Header, IconButton, NumberInput, Row, Section, Tap, Txt, haptic, useTween } from '@/ui/kit';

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
  const { t, rtl } = useT();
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
    discount: existing ? existingDiscount(existing) : '',
    printedTotal: existing ? existing.amount : null,
    image: null,
  }));
  const [payer, setPayer] = useState(existing?.paidBy.id ?? me?.id ?? trip.participants[0].id);
  const [pickCur, setPickCur] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'items' | 'assign'>('items');
  const [visited, setVisited] = useState(false);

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
        items: items.length ? items : [blankItem()],
        tax: parsed.tax ? parsed.tax.toFixed(currencyDecimals(parsed.currency ?? d.currency)) : '',
        tip: parsed.tip ? parsed.tip.toFixed(currencyDecimals(parsed.currency ?? d.currency)) : '',
        discount: parsed.discount ? parsed.discount.toFixed(currencyDecimals(parsed.currency ?? d.currency)) : '',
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

  const save = async () => {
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
      paidBy: (trip.participants.find((p) => p.id === payer) ?? existing?.paidBy)!,
      shares: toShares(r.amounts, trip.participants, r.total),
      currencyCode: draft.currency,
      splitMode: 'items',
      items,
      tax: extras.tax || null,
      tip: extras.tip || null,
      note: existing?.note ?? null,
      repeat: existing?.repeat ?? null,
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

  // Steps slide like a push: forward comes in from the trailing edge, back from the leading edge.
  const fromEnd = rtl ? SlideInLeft : SlideInRight;
  const fromStart = rtl ? SlideInRight : SlideInLeft;
  if (step === 'assign')
    return (
      <Animated.View key="assign" style={{ flex: 1 }} entering={fromEnd.springify().damping(24).stiffness(220)}>
        <AssignStep trip={trip} meId={me?.id} draft={draft} setDraft={setDraft} payer={payer} setPayer={setPayer} busy={busy} onBack={() => setStep('items')} onSave={save} />
      </Animated.View>
    );

  return (
    <Animated.View key="items" style={{ flex: 1 }} entering={visited ? fromStart.springify().damping(24).stiffness(220) : undefined}>
    <ItemsStep
      draft={draft}
      setDraft={setDraft}
      failed={failed}
      onPickCurrency={() => setPickCur(true)}
      onNext={() => {
        const kept = draft.items.filter((i) => i.name.trim() || i.price > 0);
        if (!kept.length) return Alert.alert(t('expense_need_amount'));
        setDraft((d) => ({ ...d, items: kept }));
        setVisited(true);
        setStep('assign');
      }}
      pickerEl={<CurrencyPicker visible={pickCur} value={draft.currency} onClose={() => setPickCur(false)} onPick={(code) => setDraft((d) => ({ ...d, currency: code }))} recent={[trip.baseCurrencyCode]} />}
    />
    </Animated.View>
  );
}

/** The discount isn't stored on its own: it is what items + tax + tip exceed the total by. */
function existingDiscount(e: Expense): string {
  const dec = currencyDecimals(e.currencyCode || '');
  const gap = (e.items ?? []).reduce((a, i) => a + i.price, 0) + (e.tax ?? 0) + (e.tip ?? 0) - e.amount;
  return gap >= Math.pow(10, -dec) / 2 ? gap.toFixed(dec) : '';
}

/** Leaving the review loses the scanned items and assignments, so ask first. */
function confirmDiscard() {
  confirm(tr('receipt_discard_title'), tr('receipt_discard_body'), tr('receipt_discard'), () => router.back());
}

const blankItem = (): ReceiptItem => ({ id: uuid(), name: '', price: 0, qty: 1, assignees: [] });

/** Step 1: check what the scanner read (names, prices, tax, tip) against the paper receipt. */
function ItemsStep({
  draft,
  setDraft,
  failed,
  onNext,
  onPickCurrency,
  pickerEl,
}: {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
  failed: boolean;
  onNext: () => void;
  onPickCurrency: () => void;
  pickerEl: React.ReactNode;
}) {
  const { c } = useTheme();
  const { t } = useT();
  const [zoom, setZoom] = useState(false);
  const cur = draft.currency;
  const dec = currencyDecimals(cur);
  const extras = { tax: parseAmount(draft.tax), tip: parseAmount(draft.tip), discount: parseAmount(draft.discount) };
  const result = itemizedSplit(draft.items, ['x'], extras, dec);
  const matches = draft.printedTotal !== null && Math.abs(result.total - draft.printedTotal) < 0.02;
  const updateItem = (id: string, patch: Partial<ReceiptItem>) => setDraft((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('receipt_check')} subtitle={t('receipt_step', { n: 1 })} close onClose={confirmDiscard} />
      <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, paddingBottom: 140 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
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
          {draft.image && (
            <Tap onPress={() => setZoom(true)} accessibilityLabel={t('receipt_photo')}>
              <Image source={{ uri: draft.image }} style={{ width: 56, height: 72, borderRadius: 10, backgroundColor: c.surface2 }} contentFit="cover" />
            </Tap>
          )}
          <Field containerStyle={{ flex: 1 }} placeholder={t('expense_title_placeholder')} value={draft.title} onChangeText={(v) => setDraft((d) => ({ ...d, title: v }))} maxLength={80} />
          <CurrencyPill code={cur} onPress={onPickCurrency} />
        </Row>
        <View style={{ marginTop: 12 }}>
          <DateField value={draft.date} onChange={(d) => setDraft((x) => ({ ...x, date: d }))} />
        </View>

        <Section
          title={draft.items.length ? t('receipt_found', { count: draft.items.length }) : t('expense_items')}
          right={
            <Tap onPress={() => setDraft((d) => ({ ...d, items: [...d.items, blankItem()] }))}>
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
            {t('receipt_check_hint')}
          </Txt>
          <Card padded={false}>
            {draft.items.map((it, i) => (
              <View key={it.id}>
                {i > 0 && <Divider inset={16} />}
                <Row gap={8} style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                  <TextInput
                    value={it.name}
                    onChangeText={(v) => updateItem(it.id, { name: v })}
                    placeholder={t('receipt_item_name')}
                    placeholderTextColor={c.text3}
                    selectionColor={c.primary}
                    style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: '600', paddingVertical: 6 }}
                  />
                  {it.qty > 1 && <Txt v="caption">×{it.qty}</Txt>}
                  <PriceInput value={it.price} decimals={dec} onChange={(v) => updateItem(it.id, { price: v })} />
                  <IconButton label={t('delete')} tone="clear" size={30} icon={<Trash2 size={16} color={c.text3} />} onPress={() => setDraft((d) => ({ ...d, items: d.items.filter((x) => x.id !== it.id) }))} />
                </Row>
              </View>
            ))}
          </Card>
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
      </ScrollView>
      <BottomBar>
        <Button title={t('receipt_next')} onPress={onNext} disabled={result.total <= 0} />
      </BottomBar>
      {pickerEl}
      {draft.image && (
        <Modal visible={zoom} animationType="fade" onRequestClose={() => setZoom(false)}>
          <View style={{ flex: 1, backgroundColor: '#000' }}>
            <Image source={{ uri: draft.image }} style={{ flex: 1 }} contentFit="contain" />
            <View style={{ position: 'absolute', top: 56, end: 20 }}>
              <IconButton label={t('close')} tone="soft" icon={<X size={20} color={c.text} />} onPress={() => setZoom(false)} />
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const EVERYONE = '__all__';

/** Step 2: pick a person, then tap everything they had. The way you would do it at the table. */
function AssignStep({
  trip,
  meId,
  draft,
  setDraft,
  payer,
  setPayer,
  busy,
  onBack,
  onSave,
}: {
  trip: Trip;
  meId?: string;
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
  payer: string;
  setPayer: (id: string) => void;
  busy: boolean;
  onBack: () => void;
  onSave: () => void;
}) {
  const { c } = useTheme();
  const { t } = useT();
  const people = trip.participants;
  const ids = people.map((p) => p.id);
  const [active, setActive] = useState<string>(meId ?? people[0].id);
  const cur = draft.currency;
  const dec = currencyDecimals(cur);
  const extras = { tax: parseAmount(draft.tax), tip: parseAmount(draft.tip), discount: parseAmount(draft.discount) };
  const result = useMemo(() => itemizedSplit(draft.items, ids, extras, dec), [draft.items, ids.join(), extras.tax, extras.tip, extras.discount, dec]); // eslint-disable-line react-hooks/exhaustive-deps
  const rolledTotal = useTween(result.total);
  const label = (id: string) => (id === meId ? t('you') : (people.find((p) => p.id === id)?.name ?? ''));
  const unassigned = draft.items.filter((i) => !i.assignees.some((a) => ids.includes(a))).length;
  const sharedByAll = (it: ReceiptItem) => ids.every((id) => it.assignees.includes(id));

  const tapItem = (it: ReceiptItem) => {
    haptic.tap();
    setDraft((d) => ({
      ...d,
      items: d.items.map((i) => {
        if (i.id !== it.id) return i;
        if (active === EVERYONE) return { ...i, assignees: sharedByAll(i) ? [] : [...ids] };
        return { ...i, assignees: i.assignees.includes(active) ? i.assignees.filter((x) => x !== active) : [...i.assignees, active] };
      }),
    }));
  };

  /** "2 x Burger 60" becomes two 30 lines, so each burger can go to a different person. */
  const splitUnits = (it: ReceiptItem) => {
    haptic.tap();
    const parts = allocate(it.price, Array(it.qty).fill(1), dec);
    const base = it.name.replace(/^\s*\d+\s*[x×]\s*/i, '');
    setDraft((d) => ({
      ...d,
      items: d.items.flatMap((i) => (i.id === it.id ? parts.map((price, n) => ({ id: n === 0 ? i.id : uuid(), name: base, price, qty: 1, assignees: n === 0 ? i.assignees : [] })) : [i])),
    }));
  };

  const chip = (id: string, name: string, amount: number | null, avatar: React.ReactNode) => {
    const on = active === id;
    return (
      <Tap
        key={id}
        onPress={() => {
          haptic.tap();
          setActive(id);
        }}
        accessibilityLabel={name}
        accessibilityState={{ selected: on }}
        style={{ alignItems: 'center', width: 76, gap: 4, paddingVertical: 8, borderRadius: radius.m, backgroundColor: on ? c.primarySoft : 'transparent' }}
      >
        <View style={{ padding: 2, borderRadius: 26, borderWidth: 2.5, borderColor: on ? c.primary : 'transparent' }}>{avatar}</View>
        <Txt v="caption" numberOfLines={1} color={on ? c.primary : c.text} style={{ fontWeight: on ? '800' : '600' }}>
          {name}
        </Txt>
        {amount === null ? (
          <Txt v="caption" style={{ fontSize: 11 }}>
            {' '}
          </Txt>
        ) : (
          <AmountText v="caption" numberOfLines={1} color={c.text2} style={{ fontSize: 11 }} value={amount} currency={cur} />
        )}
      </Tap>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('receipt_assign_title')} subtitle={t('receipt_step', { n: 2 })} close onClose={confirmDiscard} right={<Tap onPress={onBack}><Txt v="sub" color={c.primary} style={{ fontWeight: '700' }}>{t('receipt_back_items')}</Txt></Tap>} />
      <View style={{ backgroundColor: c.bg, paddingBottom: 6 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 4 }}>
          {people.map((p) => chip(p.id, label(p.id), result.amounts[p.id] ?? 0, <Avatar name={p.name} id={p.id} size={44} faded={!p.isClaimed} />))}
          {chip(
            EVERYONE,
            t('receipt_everyone'),
            null,
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Users size={20} color={c.primary} />
            </View>,
          )}
        </ScrollView>
        <Txt v="caption" center style={{ marginTop: 6, marginHorizontal: 24 }}>
          {active === EVERYONE ? t('receipt_hint_everyone') : active === meId ? t('receipt_hint_me') : t('receipt_hint_person', { name: label(active) })}
        </Txt>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 8, paddingBottom: 140 }}>
        {unassigned > 0 && (
          <Row gap={8} style={{ backgroundColor: c.amberSoft, borderRadius: radius.m, padding: 12, marginBottom: 12 }}>
            <AlertTriangle size={16} color={c.amber} />
            <Txt v="caption" color={c.amberText} style={{ flex: 1, fontWeight: '600' }}>
              {t('receipt_unassigned', { count: unassigned })}
            </Txt>
          </Row>
        )}
        <View style={{ gap: 8 }}>
          {draft.items.map((it) => {
            const who = it.assignees.filter((a) => ids.includes(a));
            const all = who.length === ids.length && ids.length > 1;
            const mine = active !== EVERYONE && who.includes(active);
            const lit = mine || (active === EVERYONE && all);
            return (
              <Card key={it.id} onPress={() => tapItem(it)} style={{ padding: 14, borderWidth: 2, borderColor: lit ? c.primary : 'transparent', backgroundColor: lit ? c.primarySoft : c.surface }}>
                <Row gap={10}>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Txt v="bodyStrong" numberOfLines={2}>
                      {it.qty > 1 ? `${it.qty}× ` : ''}
                      {it.name || t('receipt_item_name')}
                    </Txt>
                    {who.length === 0 ? (
                      <Txt v="caption" color={c.amberText} style={{ fontWeight: '600' }}>
                        {t('receipt_not_assigned')}
                      </Txt>
                    ) : all ? (
                      <Row gap={4}>
                        <Users size={14} color={c.text2} />
                        <Txt v="caption">{t('receipt_shared_all')}</Txt>
                      </Row>
                    ) : (
                      <Row gap={8}>
                        <AvatarStack people={people.filter((p) => who.includes(p.id))} size={22} max={5} />
                        <Txt v="caption" numberOfLines={1} style={{ flex: 1 }}>
                          {who.length > 1 ? t('receipt_each', { amount: money(it.price / who.length, cur) }) : label(who[0])}
                        </Txt>
                      </Row>
                    )}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 6 }}>
                    <Txt v="bodyStrong">{money(it.price, cur)}</Txt>
                    {it.qty > 1 && it.qty <= 20 && (
                      <Tap onPress={() => splitUnits(it)} style={{ paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: c.surface2, justifyContent: 'center' }}>
                        <Txt v="caption" color={c.primary} style={{ fontWeight: '700' }}>
                          {t('receipt_split_units', { count: it.qty })}
                        </Txt>
                      </Tap>
                    )}
                  </View>
                  <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: lit ? c.primary : c.line, backgroundColor: lit ? c.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                    {lit && (
                      <Animated.View entering={ZoomIn.springify().damping(11).stiffness(380)} exiting={ZoomOut.duration(120)}>
                        <Check size={15} color="#fff" strokeWidth={3} />
                      </Animated.View>
                    )}
                  </View>
                </Row>
              </Card>
            );
          })}
        </View>

        <Section title={t('receipt_per_person')}>
          <Card padded={false}>
            {people
              .filter((p) => (result.amounts[p.id] ?? 0) > 0)
              .map((p, i) => (
                <Animated.View key={p.id} entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} layout={LinearTransition.springify().damping(20)}>
                  {i > 0 && <Divider inset={60} />}
                  <Row style={{ padding: 12, paddingHorizontal: 16 }}>
                    <Avatar name={p.name} id={p.id} size={32} faded={!p.isClaimed} />
                    <Txt v="bodyStrong" style={{ flex: 1 }}>
                      {label(p.id)}
                    </Txt>
                    <AmountText v="mono" value={result.amounts[p.id]} currency={cur} />
                  </Row>
                </Animated.View>
              ))}
            {(extras.tax > 0 || extras.tip > 0 || extras.discount > 0) && (
              <Txt v="caption" style={{ paddingHorizontal: 16, paddingBottom: 12 }}>
                {t('receipt_extras_note')}
              </Txt>
            )}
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
      <BottomBar>
        <Button title={`${t('receipt_continue')} · ${money(rolledTotal, cur)}`} onPress={onSave} loading={busy} disabled={result.total <= 0} />
      </BottomBar>
    </View>
  );
}

function PriceInput({ value, decimals, onChange }: { value: number; decimals: number; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const [text, setText] = useState(value ? value.toFixed(decimals) : '');
  return (
    <NumberInput
      value={text}
      onChangeText={(raw) => {
        const v = cleanAmountInput(raw);
        setText(v);
        onChange(parseAmount(v));
      }}
      placeholder="0.00"
      placeholderTextColor={c.text3}
      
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
      <NumberInput
        value={value}
        onChangeText={(v) => onChange(cleanAmountInput(v))}
        placeholder="0.00"
        placeholderTextColor={c.text3}
        
        style={{ width: 96, height: 38, borderRadius: radius.s, backgroundColor: c.surface2, color: c.text, textAlign: 'center', fontWeight: '700', fontSize: 15 }}
      />
    </Row>
  );
}

function titleCase(s: string) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|\s|-)(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
}
