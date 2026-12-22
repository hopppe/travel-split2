import { router, useLocalSearchParams } from 'expo-router';
import { CopyPlus, Pencil, Repeat, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';

import { deleteExpense } from '@/lib/actions';
import { baseFactor, meIn } from '@/lib/balances';
import { confirm, showError } from '@/lib/errors';
import { longDate, money, shortDate } from '@/lib/format';
import { useT, type TKey } from '@/lib/i18n';
import { useApp, useTrip } from '@/lib/store';
import { CATEGORY_META, useTheme } from '@/lib/theme';
import { isPayment, payersOf } from '@/lib/types';
import { Avatar, Button, Card, Divider, Empty, Header, IconButton, Row, Screen, Section, Txt, haptic } from '@/ui/kit';

export default function ExpenseDetail() {
  const { id, eid } = useLocalSearchParams<{ id: string; eid: string }>();
  const trip = useTrip(id);
  const uid = useApp((s) => s.uid);
  const { c } = useTheme();
  const { t, lang } = useT();
  const e = trip?.expenses.find((x) => x.id === eid);

  if (!trip || !e)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header />
        <Empty emoji="🫥" title={t(trip ? 'expense_not_found' : 'error_not_found')} />
      </View>
    );

  const me = meIn(trip, uid);
  const cur = e.currencyCode || trip.baseCurrencyCode;
  const pay = isPayment(e);
  const meta = CATEGORY_META[e.category] ?? CATEGORY_META.Other;
  const nameOf = (mid: string, fb: string) => (mid === me?.id ? t('you') : (trip.participants.find((p) => p.id === mid)?.name ?? fb));
  const addedBy = e.addedBy ? nameOf(e.addedBy.id, e.addedBy.name) : null;

  const remove = () =>
    confirm(t('expense_delete_confirm'), t('expense_delete_body'), t('delete'), async () => {
      router.back();
      try {
        await deleteExpense(trip.id, e.id);
        haptic.success();
      } catch (err) {
        showError(err);
      }
    });

  const edit = () => {
    if (pay) return;
    router.push(e.splitMode === 'items' && e.items?.length ? `/group/${trip.id}/receipt?eid=${e.id}` : `/group/${trip.id}/expense?eid=${e.id}`);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header
        right={
          <Row gap={8}>
            {!pay && <IconButton label={t('edit')} icon={<Pencil size={18} color={c.text} />} onPress={edit} />}
            <IconButton label={t('delete')} icon={<Trash2 size={18} color={c.red} />} onPress={remove} />
          </Row>
        }
      />
      <Screen>
        <View style={{ alignItems: 'center', paddingVertical: 10, gap: 8 }}>
          <View style={{ width: 72, height: 72, borderRadius: 24, backgroundColor: pay ? c.greenSoft : meta.color + '22', alignItems: 'center', justifyContent: 'center' }}>
            <Txt style={{ fontSize: 34 }}>{pay ? '💸' : meta.emoji}</Txt>
          </View>
          <Txt v="h2" center>
            {pay ? (e.paidBy.id === me?.id ? t('payment_you_paid', { to: e.shares[0] ? nameOf(e.shares[0].user.id, e.shares[0].user.name) : '' }) : e.shares[0]?.user.id === me?.id ? t('payment_paid_you', { from: nameOf(e.paidBy.id, e.paidBy.name) }) : t('payment_row', { from: nameOf(e.paidBy.id, e.paidBy.name), to: e.shares[0] ? nameOf(e.shares[0].user.id, e.shares[0].user.name) : '' })) : e.title}
          </Txt>
          <Txt v="hero">{money(e.amount, cur)}</Txt>
          {cur !== trip.baseCurrencyCode && <Txt v="caption">≈ {money(e.amount * baseFactor(e, trip.baseCurrencyCode), trip.baseCurrencyCode)}</Txt>}
          <Txt v="sub">
            {longDate(e.date, lang)}
            {!pay ? ` · ${t(`cat_${e.category}` as TKey)}` : ''}
          </Txt>
          {!!e.repeat && !!e.repeatNext && (
            <Row gap={6}>
              <Repeat size={14} color={c.primary} />
              <Txt v="caption" color={c.primary} style={{ fontWeight: '700' }}>
                {t('repeat_next', { date: shortDate(e.repeatNext, lang) })}
              </Txt>
            </Row>
          )}
        </View>

        <Section title={t('expense_paid_by')}>
          <Card style={{ gap: 12 }}>
            {payersOf(e).map((p) => (
              <Row key={p.user.id}>
                <Avatar name={p.user.name} id={p.user.id} size={38} />
                <Txt v="bodyStrong" style={{ flex: 1 }}>
                  {nameOf(p.user.id, p.user.name)}
                </Txt>
                <Txt v="mono">{money(p.amount, cur)}</Txt>
              </Row>
            ))}
          </Card>
        </Section>

        <Section title={pay ? t('settle_to') : t('expense_split_between')}>
          <Card padded={false}>
            {e.shares.map((s, i) => (
              <View key={s.user.id + i}>
                {i > 0 && <Divider inset={64} />}
                <Row style={{ padding: 14 }}>
                  <Avatar name={s.user.name} id={s.user.id} size={36} />
                  <Txt v="bodyStrong" style={{ flex: 1 }}>
                    {nameOf(s.user.id, s.user.name)}
                  </Txt>
                  <Txt v="sub" color={c.text}>
                    {money(s.amount, cur)}
                  </Txt>
                </Row>
              </View>
            ))}
          </Card>
        </Section>

        {!!e.items?.length && (
          <Section title={t('expense_items')}>
            <Card style={{ gap: 10 }}>
              {e.items.map((it) => (
                <Row key={it.id}>
                  <Txt v="body" style={{ flex: 1 }} numberOfLines={1}>
                    {it.qty > 1 ? `${it.qty}× ` : ''}
                    {it.name}
                  </Txt>
                  <Txt v="caption" numberOfLines={1} style={{ maxWidth: 120 }}>
                    {it.assignees.length ? it.assignees.map((a) => nameOf(a, '?')).join(', ') : t('receipt_everyone')}
                  </Txt>
                  <Txt v="sub" color={c.text} style={{ minWidth: 64, textAlign: 'right' }}>
                    {money(it.price, cur)}
                  </Txt>
                </Row>
              ))}
              {!!e.tax && <Extra label={t('receipt_tax')} v={money(e.tax, cur)} />}
              {!!e.tip && <Extra label={t('receipt_tip')} v={money(e.tip, cur)} />}
            </Card>
          </Section>
        )}

        {!!e.note && (
          <Section title={t('expense_note')}>
            <Card>
              <Txt v="body">{e.note}</Txt>
            </Card>
          </Section>
        )}
        {!pay && (
          <Button style={{ marginTop: 22 }} kind="secondary" title={t('expense_again')} icon={<CopyPlus size={18} color={c.primary} />} onPress={() => router.replace(`/group/${trip.id}/expense?copy=${encodeURIComponent(e.id)}`)} />
        )}
        {addedBy && (
          <Txt v="caption" center style={{ marginTop: 20 }}>
            {t('expense_added_by', { name: addedBy })}
          </Txt>
        )}
      </Screen>
    </View>
  );
}

function Extra({ label, v }: { label: string; v: string }) {
  return (
    <Row>
      <Txt v="sub" style={{ flex: 1 }}>
        {label}
      </Txt>
      <Txt v="sub">{v}</Txt>
    </Row>
  );
}
