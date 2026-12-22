import { Redirect, router } from 'expo-router';
import { CloudOff, Plus, Settings, ShieldCheck, UserPlus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, View } from 'react-native';
import Animated, { FadeInDown, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { balances, meIn } from '@/lib/balances';
import { convert, isSettled } from '@/lib/currency';
import { money } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { refreshGroups } from '@/lib/session';
import { useApp } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import type { Trip } from '@/lib/types';
import { AmountText, AvatarStack, Button, Card, Empty, IconButton, Row, Txt } from '@/ui/kit';

function lastActivity(t: Trip) {
  let m = t.createdAt?.getTime() ?? 0;
  for (const e of t.expenses) m = Math.max(m, e.createdAt?.getTime() ?? e.date.getTime());
  return m;
}

export default function Home() {
  const { c } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const profile = useApp((s) => s.profile);
  const uid = useApp((s) => s.uid);
  const tripsMap = useApp((s) => s.trips);
  const loaded = useApp((s) => s.tripsLoaded);
  const error = useApp((s) => s.tripsError);
  const cur = useApp((s) => s.settings.defaultCurrency);
  const guest = useApp((s) => s.isAnonymous);
  const unsynced = useApp((s) => s.unsynced);
  const backupHidden = useApp((s) => s.settings.backupHidden);
  const setSettings = useApp((s) => s.setSettings);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    await refreshGroups().catch((e) => console.warn('[home] refresh failed', e)); // offline: the banner and cached groups say enough
    setRefreshing(false);
  };
  // Worth asking once there is something to lose.
  const showBackup = guest && !backupHidden && Object.values(tripsMap).some((trip) => trip.expenses.length >= 3);

  const rows = useMemo(() => {
    return Object.values(tripsMap)
      .map((trip) => {
        const me = meIn(trip, uid);
        const bal = me ? (balances(trip)[me.id] ?? 0) : 0;
        return { trip, bal };
      })
      .sort((a, b) => lastActivity(b.trip) - lastActivity(a.trip));
  }, [tripsMap, uid]);

  const totals = useMemo(() => {
    let owed = 0;
    let owe = 0;
    for (const r of rows) {
      const v = convert(r.bal, r.trip.baseCurrencyCode, cur);
      if (v > 0.005) owed += v;
      else if (v < -0.005) owe += -v;
    }
    return { owed, owe };
  }, [rows, cur]);

  if (!profile) return <Redirect href="/welcome" />;

  const header = (
    <View>
      <Row style={{ justifyContent: 'space-between', marginBottom: 18 }}>
        <Txt v="title" style={{ flex: 1 }}>
          EquiSplit
        </Txt>
        <IconButton label={t('settings_title')} icon={<Settings size={20} color={c.text} />} onPress={() => router.push('/settings')} />
      </Row>

      <Animated.View entering={FadeInDown.springify().damping(18)} style={{ borderRadius: 26, padding: 20, backgroundColor: c.primary, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: c.hero2, opacity: 0.55, top: -90, end: -60 }} />
        <View style={{ position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: '#ffffff', opacity: 0.07, bottom: -60, start: -30 }} />
        <Txt v="label" color="rgba(255,255,255,0.75)">
          {t('home_overall')}
        </Txt>
        {totals.owed < 0.005 && totals.owe < 0.005 ? (
          <Txt v="h2" color="#fff" style={{ marginTop: 10 }}>
            {t('home_all_settled')} ✨
          </Txt>
        ) : (
          <Row style={{ marginTop: 10, alignItems: 'flex-end' }} gap={24}>
            <View>
              <Txt v="caption" color="rgba(255,255,255,0.75)">
                {t('home_you_are_owed')}
              </Txt>
              <AmountText v="hero" color="#fff" style={{ fontSize: 30 }} value={totals.owed} currency={cur} countUp />
            </View>
            <View>
              <Txt v="caption" color="rgba(255,255,255,0.75)">
                {t('home_you_owe')}
              </Txt>
              <AmountText v="hero" color="rgba(255,255,255,0.9)" style={{ fontSize: 30 }} value={totals.owe} currency={cur} countUp />
            </View>
          </Row>
        )}
      </Animated.View>

      <Row style={{ marginTop: 14 }} gap={10}>
        <Button title={t('home_new_group')} icon={<Plus size={18} color={c.onPrimary} />} onPress={() => router.push('/new-group')} style={{ flex: 1 }} />
        <Button title={t('home_join')} kind="secondary" icon={<UserPlus size={18} color={c.primary} />} onPress={() => router.push('/join')} style={{ flex: 1 }} />
      </Row>

      {unsynced > 0 && (
        <Row gap={10} style={{ marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: c.amberSoft }}>
          <CloudOff size={18} color={c.amberText} />
          <Txt v="caption" color={c.amberText} style={{ flex: 1 }}>
            {t('home_unsynced', { count: unsynced })}
          </Txt>
        </Row>
      )}

      {showBackup && (
        <Card style={{ marginTop: 14, gap: 12 }}>
          <Row>
            <ShieldCheck size={24} color={c.primary} />
            <View style={{ flex: 1 }}>
              <Txt v="bodyStrong">{t('home_backup_title')}</Txt>
              <Txt v="caption" style={{ marginTop: 2 }}>
                {t('home_backup_body')}
              </Txt>
            </View>
          </Row>
          <Row gap={8}>
            <Button small title={t('home_backup_action')} onPress={() => router.push('/account?mode=create')} style={{ flex: 1 }} />
            <Button small kind="ghost" title={t('not_now')} onPress={() => setSettings({ backupHidden: true })} style={{ flex: 1 }} />
          </Row>
        </Card>
      )}

      {rows.length > 0 && (
        <Txt v="label" style={{ marginTop: 26, marginBottom: 10, marginStart: 4 }}>
          {t('home_groups')}
        </Txt>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Animated.FlatList
        data={rows}
        keyExtractor={(r) => r.trip.id}
        contentContainerStyle={{ padding: 16, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 40, gap: 10 }}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} colors={[c.primary]} progressViewOffset={insets.top} />}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          !loaded ? (
            <View style={{ padding: 40, alignItems: 'center', gap: 12 }}>
              <ActivityIndicator color={c.primary} />
              <Txt v="sub">{t('home_loading')}</Txt>
            </View>
          ) : error ? (
            <Empty emoji="📡" title={t('home_load_error')} body={t('error_offline')} />
          ) : (
            <Empty emoji="🧳" title={t('home_empty_title')} body={t('home_empty_body')} />
          )
        }
        itemLayoutAnimation={LinearTransition.springify().damping(20)}
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.springify().damping(18).delay(Math.min(index, 8) * 45 + 60)}>
            <GroupCard trip={item.trip} bal={item.bal} />
          </Animated.View>
        )}
      />
    </View>
  );
}

function GroupCard({ trip, bal }: { trip: Trip; bal: number }) {
  const { c } = useTheme();
  const { t } = useT();
  const settled = isSettled(bal, trip.baseCurrencyCode);
  return (
    <Card onPress={() => router.push(`/group/${trip.id}`)} style={{ paddingVertical: 14 }}>
      <Row>
        <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
          <Txt style={{ fontSize: 26 }}>{trip.emoji || '✈️'}</Txt>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Txt v="h3" numberOfLines={1}>
            {trip.name}
          </Txt>
          <AvatarStack people={trip.participants} size={22} max={5} />
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          {settled ? (
            <Txt v="caption">{t('group_settled')}</Txt>
          ) : (
            <>
              <Txt v="caption" color={bal > 0 ? c.green : c.red}>
                {bal > 0 ? t('group_owes_you') : t('group_you_owe')}
              </Txt>
              <Txt v="mono" color={bal > 0 ? c.green : c.red}>
                {money(Math.abs(bal), trip.baseCurrencyCode)}
              </Txt>
            </>
          )}
        </View>
      </Row>
    </Card>
  );
}

