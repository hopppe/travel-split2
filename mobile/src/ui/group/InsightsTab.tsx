import { View } from 'react-native';

import type { Stats } from '@/lib/balances';
import { money } from '@/lib/format';
import { useT, type TKey } from '@/lib/i18n';
import { CATEGORY_META, useTheme } from '@/lib/theme';
import type { Trip } from '@/lib/types';

import { AmountText, Avatar, Card, Empty, GrowBar, Row, Section, Txt } from '../kit';

export function InsightsTab({ trip, st }: { trip: Trip; st: Stats }) {
  const { c } = useTheme();
  const { t } = useT();
  const base = trip.baseCurrencyCode;
  if (!st.count) return <Empty emoji="📊" title={t('insights_empty')} />;
  const maxCat = Math.max(...st.byCategory.map((x) => x.amount), 1);
  const maxPerson = Math.max(...st.byMember.map((x) => Math.max(x.paid, x.share)), 1);

  return (
    <View>
      <Row gap={10} style={{ marginTop: 22 }}>
        <Card style={{ flex: 1 }}>
          <Txt v="caption">{t('insights_total')}</Txt>
          <AmountText v="h2" style={{ marginTop: 4 }} value={st.total} currency={base} countUp />
          <Txt v="caption" style={{ marginTop: 2 }}>
            {t('insights_expenses_count', { count: st.count })}
          </Txt>
        </Card>
        <Card style={{ flex: 1 }}>
          <Txt v="caption">{t('insights_your_share')}</Txt>
          <AmountText v="h2" color={c.primary} style={{ marginTop: 4 }} value={st.myTotal} currency={base} countUp />
          <Txt v="caption" style={{ marginTop: 2 }}>
            {st.total ? Math.round((st.myTotal / st.total) * 100) : 0}%
          </Txt>
        </Card>
      </Row>

      <Section title={t('insights_by_category')}>
        <Card style={{ gap: 14 }}>
          {st.byCategory.map((x, i) => {
            const meta = CATEGORY_META[x.category] ?? CATEGORY_META.Other;
            return (
              <View key={x.category} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt v="bodyStrong">
                    {meta.emoji} {t(`cat_${x.category}` as TKey)}
                  </Txt>
                  <Txt v="sub" color={c.text}>
                    {money(x.amount, base)} · {Math.round((x.amount / st.total) * 100)}%
                  </Txt>
                </Row>
                <GrowBar pct={x.amount / maxCat} color={meta.color} delay={i * 60} />
              </View>
            );
          })}
        </Card>
      </Section>

      <Section title={t('insights_by_person')}>
        <Card style={{ gap: 16 }}>
          {st.byMember.map((x) => (
            <Row key={x.member.id} style={{ alignItems: 'flex-start' }}>
              <Avatar name={x.member.name} id={x.member.id} size={34} faded={!x.member.isClaimed} />
              <View style={{ flex: 1, gap: 5 }}>
                <Txt v="bodyStrong" numberOfLines={1}>
                  {x.member.name}
                </Txt>
                <Bar value={x.share} max={maxPerson} color={c.primary} label={t('insights_share', { amount: money(x.share, base) })} />
                <Bar value={x.paid} max={maxPerson} color={c.green} label={t('insights_paid', { amount: money(x.paid, base) })} />
              </View>
            </Row>
          ))}
        </Card>
      </Section>
    </View>
  );
}

function Bar({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  return (
    <View style={{ gap: 3 }}>
      <GrowBar pct={Math.max(0.01, value / max)} color={color} height={6} delay={120} />
      <Txt v="caption">{label}</Txt>
    </View>
  );
}
