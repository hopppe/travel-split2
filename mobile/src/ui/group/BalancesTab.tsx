import { router } from 'expo-router';
import { ArrowRight, BellRing } from 'lucide-react-native';
import { Share, View } from 'react-native';

import type { Debt } from '@/lib/balances';
import { shareUrl } from '@/lib/firebase';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import type { Trip } from '@/lib/types';

import { Avatar, Button, Card, Divider, Empty, Row, Section, Txt } from '../kit';

export function BalancesTab({ trip, bal, debts, meId }: { trip: Trip; bal: Record<string, number>; debts: Debt[]; meId?: string }) {
  const { c } = useTheme();
  const { t, rtl } = useT();
  const base = trip.baseCurrencyCode;
  const name = (id: string, fallback: string) => (id === meId ? t('you') : fallback);
  const people = [...trip.participants].sort((a, b) => (bal[b.id] ?? 0) - (bal[a.id] ?? 0));

  const remind = (d: Debt) => {
    const msg = t('remind_message', { name: d.from.name.split(' ')[0], amount: money(d.amount, base), group: trip.name, link: shareUrl(trip.inviteCode) });
    Share.share({ message: msg }).catch(() => {});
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
                  <View style={{ padding: 14, gap: 12 }}>
                    <Row>
                      <Avatar name={d.from.name} id={d.from.id} size={36} faded={!d.from.isClaimed} />
                      <ArrowRight size={16} color={c.text3} style={{ transform: [{ scaleX: rtl ? -1 : 1 }] }} />
                      <Avatar name={d.to.name} id={d.to.id} size={36} faded={!d.to.isClaimed} />
                      <View style={{ flex: 1 }}>
                        <Txt v="sub" color={c.text} numberOfLines={2}>
                          <Txt v="sub" color={c.text} style={{ fontWeight: '700' }}>
                            {name(d.from.id, d.from.name)}
                          </Txt>{' '}
                          {t('owes')}{' '}
                          <Txt v="sub" color={c.text} style={{ fontWeight: '700' }}>
                            {name(d.to.id, d.to.name)}
                          </Txt>
                        </Txt>
                      </View>
                      <Txt v="mono" color={d.from.id === meId ? c.red : d.to.id === meId ? c.green : c.text}>
                        {money(d.amount, base)}
                      </Txt>
                    </Row>
                    <Row gap={8} style={{ justifyContent: 'flex-end' }}>
                      {d.to.id === meId && (
                        <Button small kind="ghost" title={t('remind')} icon={<BellRing size={16} color={c.primary} />} onPress={() => remind(d)} />
                      )}
                      <Button
                        small
                        kind={mine ? 'primary' : 'secondary'}
                        title={t('record')}
                        onPress={() => router.push(`/group/${trip.id}/settle?from=${encodeURIComponent(d.from.id)}&to=${encodeURIComponent(d.to.id)}&amount=${d.amount.toFixed(2)}`)}
                      />
                    </Row>
                  </View>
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
                    <Txt v="caption" color={Math.abs(v) < 0.01 ? c.text2 : v > 0 ? c.green : c.red}>
                      {Math.abs(v) < 0.01 ? t('is_settled') : v > 0 ? t('gets_back', { amount: money(v, base) }) : t('owes_amount', { amount: money(-v, base) })}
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
