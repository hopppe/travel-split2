import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeftRight, Plus, Repeat, ScanLine, Search, Settings2, UserPlus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { balances, expenseImpact, meIn, simplifyDebts, stats } from '@/lib/balances';
import { isSettled } from '@/lib/currency';
import { money, monthKey, monthShort } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { refreshGroups } from '@/lib/session';
import { useApp, useTrip } from '@/lib/store';
import { CATEGORY_META, useTheme } from '@/lib/theme';
import { isPayment, payersOf, type Expense, type Trip } from '@/lib/types';
import { BalancesTab } from '@/ui/group/BalancesTab';
import { InsightsTab } from '@/ui/group/InsightsTab';
import { AmountText, AvatarStack, Button, Empty, Field, Header, IconButton, Row, Segmented, Tap, Txt } from '@/ui/kit';

type Tab = 'expenses' | 'balances' | 'insights';
type ListItem = { kind: 'month'; key: string; label: string } | { kind: 'expense'; key: string; e: Expense };

export default function Group() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const loaded = useApp((s) => s.tripsLoaded);
  const { c } = useTheme();
  const { t } = useT();

  if (!trip) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header />
        {loaded ? <Empty emoji="🫥" title={t('error_not_found')} /> : <ActivityIndicator style={{ marginTop: 40 }} color={c.primary} />}
      </View>
    );
  }
  return <GroupBody trip={trip} />;
}

function GroupBody({ trip }: { trip: Trip }) {
  const { c } = useTheme();
  const { t, lang } = useT();
  const insets = useSafeAreaInsets();
  const uid = useApp((s) => s.uid);
  const [tab, setTab] = useState<Tab>('expenses');
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await refreshGroups().catch((e) => console.warn('[group] refresh failed', e));
    setRefreshing(false);
  };

  const me = meIn(trip, uid);
  const bal = useMemo(() => balances(trip), [trip]);
  const debts = useMemo(() => simplifyDebts(trip, bal), [trip, bal]);
  const st = useMemo(() => stats(trip, me?.id), [trip, me?.id]);
  const myBal = me ? (bal[me.id] ?? 0) : 0;
  const base = trip.baseCurrencyCode;

  const items: ListItem[] = useMemo(() => {
    if (tab !== 'expenses') return [];
    const s = q.trim().toLowerCase();
    const sorted = [...trip.expenses]
      .filter((e) => !s || e.title.toLowerCase().includes(s) || payersOf(e).some((p) => p.user.name.toLowerCase().includes(s)) || (e.note ?? '').toLowerCase().includes(s) || (e.items ?? []).some((i) => i.name.toLowerCase().includes(s)))
      .sort((a, b) => b.date.getTime() - a.date.getTime() || (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
    const out: ListItem[] = [];
    let last = '';
    for (const e of sorted) {
      const m = monthKey(e.date, lang);
      if (m !== last) {
        out.push({ kind: 'month', key: `m-${m}`, label: m });
        last = m;
      }
      out.push({ kind: 'expense', key: e.id, e });
    }
    return out;
  }, [trip.expenses, tab, q, lang]);

  const nameOf = (mid: string, fallback: string) => (mid === me?.id ? t('you') : (trip.participants.find((p) => p.id === mid)?.name ?? fallback));

  const header = (
    <View>
      {/* summary */}
      <View style={{ borderRadius: 24, padding: 18, backgroundColor: c.surface, marginTop: 4 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            {isSettled(myBal, base) ? (
              <Txt v="h2">{debts.length ? t('home_all_settled') : t('group_all_settled')} ✨</Txt>
            ) : (
              <>
                <Txt v="sub" color={myBal > 0 ? c.green : c.red} style={{ fontWeight: '700' }}>
                  {myBal > 0 ? t('group_you_are_owed') : t('group_you_owe_total')}
                </Txt>
                <AmountText v="hero" color={myBal > 0 ? c.green : c.red} style={{ marginTop: 2 }} value={Math.abs(myBal)} currency={base} countUp />
              </>
            )}
          </View>
          <Tap onPress={() => router.push(`/group/${trip.id}/members`)} style={{ alignItems: 'flex-end', gap: 6 }}>
            <AvatarStack people={trip.participants} size={30} max={4} />
            <Txt v="caption">{t('group_members', { count: trip.participants.length })}</Txt>
          </Tap>
        </Row>
        {!me && (
          <Txt v="caption" style={{ marginTop: 8 }}>
            {t('group_not_member')}
          </Txt>
        )}
      </View>

      {/* actions */}
      <Row style={{ marginTop: 14, justifyContent: 'space-between' }} gap={8}>
        <Action icon={<Plus size={22} color="#fff" />} label={t('add_expense')} primary onPress={() => router.push(`/group/${trip.id}/expense`)} />
        <Action icon={<ScanLine size={22} color={c.primary} />} label={t('scan_receipt')} onPress={() => router.push(`/group/${trip.id}/receipt`)} />
        <Action icon={<ArrowLeftRight size={22} color={c.primary} />} label={t('settle_up')} onPress={() => router.push(`/group/${trip.id}/settle`)} />
        <Action icon={<UserPlus size={22} color={c.primary} />} label={t('invite')} onPress={() => router.push(`/group/${trip.id}/invite`)} />
      </Row>

      <View style={{ marginTop: 18, marginBottom: 6 }}>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'expenses', label: t('tab_expenses') },
            { value: 'balances', label: t('tab_balances') },
            { value: 'insights', label: t('tab_insights') },
          ]}
        />
      </View>
      {tab === 'expenses' && trip.expenses.length > 6 && (
        <Animated.View entering={FadeIn}>
        <Field
          containerStyle={{ marginTop: 10 }}
          placeholder={t('search_expenses')}
          value={q}
          onChangeText={setQ}
          prefix={<Search size={18} color={c.text3} />}
          returnKeyType="search"
          autoCorrect={false}
        />
        </Animated.View>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header
        title={`${trip.emoji ?? ''} ${trip.name}`.trim()}
        subtitle={base}
        right={<IconButton label={t('group_settings')} icon={<Settings2 size={20} color={c.text} />} onPress={() => router.push(`/group/${trip.id}/edit`)} />}
      />
      <Animated.FlatList
        data={items}
        keyExtractor={(i) => i.key}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 40 }}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} colors={[c.primary]} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        itemLayoutAnimation={LinearTransition.springify().damping(20)}
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.springify().damping(18).delay(Math.min(index, 10) * 30)} exiting={FadeOut.duration(160)}>
            {item.kind === 'month' ? (
              <Txt v="label" style={{ marginTop: 18, marginBottom: 8, marginStart: 4 }}>
                {item.label}
              </Txt>
            ) : (
              <ExpenseRow e={item.e} trip={trip} meId={me?.id} nameOf={nameOf} lang={lang} />
            )}
          </Animated.View>
        )}
        ListEmptyComponent={
          tab === 'expenses' ? (
            q ? (
              <Empty emoji="🔎" title={t('no_results')} />
            ) : (
              <Empty
                emoji="🧾"
                title={t('expenses_empty_title')}
                body={t('expenses_empty_body')}
                action={trip.participants.filter((p) => p.isClaimed).length < 2 ? <Button small kind="secondary" title={t('invite_title')} icon={<UserPlus size={16} color={c.primary} />} onPress={() => router.push(`/group/${trip.id}/invite`)} /> : undefined}
              />
            )
          ) : undefined
        }
        ListFooterComponent={
          tab === 'balances' ? (
            <Animated.View key="balances" entering={FadeInDown.springify().damping(18)}>
              <BalancesTab trip={trip} bal={bal} debts={debts} meId={me?.id} />
            </Animated.View>
          ) : tab === 'insights' ? (
            <Animated.View key="insights" entering={FadeInDown.springify().damping(18)}>
              <InsightsTab trip={trip} st={st} />
            </Animated.View>
          ) : undefined
        }
      />
    </View>
  );
}

function Action({ icon, label, onPress, primary }: { icon: React.ReactNode; label: string; onPress: () => void; primary?: boolean }) {
  const { c } = useTheme();
  return (
    <Tap onPress={onPress} style={{ flex: 1, alignItems: 'center', gap: 6 }} accessibilityRole="button" accessibilityLabel={label}>
      <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: primary ? c.primary : c.surface, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <Txt v="caption" color={c.text} numberOfLines={1} style={{ fontWeight: '600' }}>
        {label}
      </Txt>
    </Tap>
  );
}

function ExpenseRow({ e, trip, meId, nameOf, lang }: { e: Expense; trip: Trip; meId?: string; nameOf: (id: string, f: string) => string; lang: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const base = trip.baseCurrencyCode;
  const cur = e.currencyCode || base;
  const pay = isPayment(e);
  const impact = expenseImpact(e, meId, base);
  const involved = payersOf(e).some((p) => p.user.id === meId) || e.shares.some((s) => s.user.id === meId);
  const meta = CATEGORY_META[e.category] ?? CATEGORY_META.Other;
  const payer = nameOf(e.paidBy.id, e.paidBy.name);
  const to = e.shares[0] ? nameOf(e.shares[0].user.id, e.shares[0].user.name) : '';

  return (
    <Tap onPress={() => router.push(`/group/${trip.id}/e/${e.id}`)} scale={0.98} style={{ marginBottom: 8 }}>
      <Row style={{ backgroundColor: c.surface, borderRadius: 18, padding: 12 }}>
        <View style={{ width: 34, alignItems: 'center' }}>
          <Txt v="caption" style={{ fontSize: 11 }}>
            {monthShort(e.date, lang)}
          </Txt>
          <Txt v="h3" style={{ lineHeight: 20 }}>
            {e.date.getDate()}
          </Txt>
        </View>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: pay ? c.greenSoft : meta.color + '22', alignItems: 'center', justifyContent: 'center' }}>
          <Txt style={{ fontSize: 20 }}>{pay ? '💸' : meta.emoji}</Txt>
        </View>
        <View style={{ flex: 1 }}>
          <Txt v="bodyStrong" numberOfLines={1}>
            {e.repeat ? <Repeat size={13} color={c.text2} /> : null}
            {e.repeat ? ' ' : ''}
            {pay ? (e.paidBy.id === meId ? t('payment_you_paid', { to }) : e.shares[0]?.user.id === meId ? t('payment_paid_you', { from: payer }) : t('payment_row', { from: payer, to })) : e.title}
          </Txt>
          <Txt v="caption" numberOfLines={1} style={{ marginTop: 2 }}>
            {pay
              ? money(e.amount, cur)
              : e.payers
                ? t('paid_by_many', { count: e.payers.length, amount: money(e.amount, cur) })
                : e.paidBy.id === meId
                ? t('you_paid', { amount: money(e.amount, cur) })
                : t('paid_by_x', { name: payer, amount: money(e.amount, cur) })}
          </Txt>
        </View>
        {!pay && (
          <View style={{ alignItems: 'flex-end' }}>
            {Math.abs(impact) < 0.005 ? (
              <Txt v="caption">{t(involved ? 'expense_even' : 'not_involved')}</Txt>
            ) : (
              <>
                <Txt v="caption" color={impact > 0 ? c.green : c.red}>
                  {impact > 0 ? t('you_lent') : t('you_borrowed')}
                </Txt>
                <Txt v="sub" color={impact > 0 ? c.green : c.red} style={{ fontWeight: '800' }}>
                  {money(Math.abs(impact), base)}
                </Txt>
              </>
            )}
          </View>
        )}
      </Row>
    </Tap>
  );
}
