import { router } from 'expo-router';
import { ArrowRight, BellRing, Share2 } from 'lucide-react-native';
import { Alert, Share, View } from 'react-native';

import { AppError, api } from '@/lib/api';

import type { Debt } from '@/lib/balances';
import { shareUrl } from '@/lib/invite';
import { currencyDecimals, isSettled } from '@/lib/currency';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { groupSummary } from '@/lib/summary';
import { useTheme } from '@/lib/theme';
import type { Trip } from '@/lib/types';

import { Avatar, Button, Card, Divider, Empty, IconButton, Row, Section, Txt } from '../kit';

export function BalancesTab({ trip, bal, debts, meId }: { trip: Trip; bal: Record<string, number>; debts: Debt[]; meId?: string }) {
  const { c } = useTheme();
  const { t, rtl } = useT();
  const base = trip.baseCurrencyCode;
  const name = (id: string, fallback: string) => (id === meId ? t('you') : fallback);
  const object = (id: string, fallback: string) => (id === meId ? t('you_object') : fallback);
  const people = [...trip.participants].sort((a, b) => (bal[b.id] ?? 0) - (bal[a.id] ?? 0));

  const shareReminder = (d: Debt) => {
    const msg = t('remind_message', { name: d.from.name.split(' ')[0], amount: money(d.amount, base), group: trip.name, link: shareUrl(trip.inviteCode) });
    Share.share({ message: msg }).catch(() => {});
  };

  /** People on the app get a push notification; anyone else gets a message you can send yourself. */
  const remind = async (d: Debt) => {
    const onApp = d.from.isClaimed && !d.from.id.startsWith('unclaimed_');
    if (!onApp) return shareReminder(d);
    try {
      const r = await api<{ delivered?: boolean }>('POST', `groups/${encodeURIComponent(trip.id)}/remind`, { to: d.from.id, amount: d.amount });
      if (!r.delivered) return shareReminder(d);
      Alert.alert(t('remind_sent_title'), t('remind_sent_body', { name: d.from.name }), [
        { text: t('remind_share_too'), onPress: () => shareReminder(d) },
        { text: t('ok'), style: 'cancel' },
      ]);
    } catch (e) {
      if (e instanceof AppError && e.code === 'too_soon') {
        Alert.alert(t('remind_too_soon'), undefined, [
          { text: t('remind_share_too'), onPress: () => shareReminder(d) },
          { text: t('ok'), style: 'cancel' },
        ]);
      } else shareReminder(d);
    }
  };

  return (
    <View>
      <Section title={t('balances_simplified')}>
        {debts.length === 0 ? (
          <Card>
            <Empty emoji="🎉" title={t('balances_all_settled')} />
          </Card>
        ) : (
          <Card padded={false}>
            {debts.map((d, i) => {
              const mine = d.from.id === meId || d.to.id === meId;
              return (
                <View key={`${d.from.id}-${d.to.id}`}>
                  {i > 0 && <Divider inset={16} />}
                  <Row style={{ padding: 14 }}>
                    <Avatar name={d.from.name} id={d.from.id} size={34} faded={!d.from.isClaimed} />
                    <ArrowRight size={14} color={c.text3} style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }} />
                    <Avatar name={d.to.name} id={d.to.id} size={34} faded={!d.to.isClaimed} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt v="sub" color={c.text} numberOfLines={2}>
                        <Txt v="sub" color={c.text} style={{ fontWeight: '700' }}>
                          {name(d.from.id, d.from.name)}
                        </Txt>{' '}
                        {t(d.from.id === meId ? 'owe' : d.to.id === meId ? 'owes_you_verb' : 'owes')}{' '}
                        <Txt v="sub" color={c.text} style={{ fontWeight: '700' }}>
                          {object(d.to.id, d.to.name)}
                        </Txt>
                      </Txt>
                      <Txt v="bodyStrong" numberOfLines={1} adjustsFontSizeToFit color={d.from.id === meId ? c.red : d.to.id === meId ? c.green : c.text}>
                        {money(d.amount, base)}
                      </Txt>
                    </View>
                    {d.to.id === meId && (
                      <IconButton label={t('remind')} tone="soft" size={36} icon={<BellRing size={17} color={c.primary} />} onPress={() => remind(d)} />
                    )}
                    <Button
                      small
                      kind={mine ? 'primary' : 'secondary'}
                      title={t('record')}
                      onPress={() => router.push(`/group/${trip.id}/settle?from=${encodeURIComponent(d.from.id)}&to=${encodeURIComponent(d.to.id)}&amount=${d.amount.toFixed(currencyDecimals(base))}`)}
                    />
                  </Row>
                </View>
              );
            })}
          </Card>
        )}
        {debts.length > 0 && (
          <Txt v="caption" style={{ marginTop: 8, marginHorizontal: 4 }}>
            {t('balances_simplified_hint')}
          </Txt>
        )}
        {trip.expenses.length > 0 && (
          <Button
            style={{ marginTop: 12 }}
            kind="secondary"
            title={t('share_summary')}
            icon={<Share2 size={18} color={c.primary} />}
            onPress={() => Share.share({ message: groupSummary(trip, debts, t) }).catch((e) => console.warn('[share] failed', e))}
          />
        )}
      </Section>

      <Section title={t('balances_people')}>
        <Card padded={false}>
          {people.map((p, i) => {
            const v = bal[p.id] ?? 0;
            return (
              <View key={p.id}>
                {i > 0 && <Divider inset={64} />}
                <Row style={{ padding: 14 }}>
                  <Avatar name={p.name} id={p.id} size={36} faded={!p.isClaimed} />
                  <View style={{ flex: 1 }}>
                    <Txt v="bodyStrong" numberOfLines={1}>
                      {name(p.id, p.name)}
                    </Txt>
                    <Txt v="caption" color={isSettled(v, base) ? c.text2 : v > 0 ? c.green : c.red}>
                      {(() => {
                        const you = p.id === meId;
                        if (isSettled(v, base)) return t(you ? 'you_are_settled' : 'is_settled');
                        return v > 0 ? t(you ? 'you_get_back' : 'gets_back', { amount: money(v, base) }) : t(you ? 'you_owe_amount' : 'owes_amount', { amount: money(-v, base) });
                      })()}
                    </Txt>
                  </View>
                  <BalanceBar v={v} max={Math.max(...Object.values(bal).map(Math.abs), 1)} />
                </Row>
              </View>
            );
          })}
        </Card>
      </Section>
    </View>
  );
}

function BalanceBar({ v, max }: { v: number; max: number }) {
  const { c } = useTheme();
  const w = Math.max(4, (Math.abs(v) / max) * 60);
  return (
    <View style={{ width: 124, flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>{v < -0.01 && <View style={{ width: w, height: 8, borderRadius: 4, backgroundColor: c.red }} />}</View>
      <View style={{ width: 2, height: 16, backgroundColor: c.line }} />
      <View style={{ flex: 1 }}>{v > 0.01 && <View style={{ width: w, height: 8, borderRadius: 4, backgroundColor: c.green }} />}</View>
    </View>
  );
}
