import { router, useLocalSearchParams } from 'expo-router';
import { Check, UserPlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { type JoinPreview, joinGroup, previewJoin } from '@/lib/actions';
import { errorText, showError } from '@/lib/errors';
import { useT } from '@/lib/i18n';
import { saveName } from '@/lib/session';
import { useApp } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { Avatar, AvatarStack, Button, Card, Divider, Empty, Field, Header, Row, Tap, Txt, haptic } from '@/ui/kit';

export default function JoinCode() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { c } = useTheme();
  const { t } = useT();
  const profile = useApp((s) => s.profile);
  const uid = useApp((s) => s.uid);
  const [preview, setPreview] = useState<JoinPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | 'new' | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    setError(null);
    setPreview(null);
    previewJoin(code)
      .then((p) => {
        setPreview(p);
        setChoice(p.claimable.length ? null : 'new');
      })
      .catch((e) => setError(errorText(e)));
  };

  useEffect(() => {
    if (uid && code) load();
  }, [uid, code]); // eslint-disable-line react-hooks/exhaustive-deps

  const join = async () => {
    if (!preview || !choice) return;
    setBusy(true);
    try {
      if (!profile) {
        // New user arriving from a link: use the picked placeholder's name, or the typed one
        const placeholder = preview.trip.participants.find((p) => p.id === choice);
        const n = choice === 'new' ? name.trim() : name.trim() || placeholder?.name || '';
        if (!n) {
          setBusy(false);
          return;
        }
        await saveName(n);
      }
      await joinGroup(preview.trip, choice === 'new' ? undefined : choice);
      haptic.success();
      router.dismissAll();
      router.push(`/group/${preview.trip.id}`);
    } catch (e) {
      showError(e);
      load();
    } finally {
      setBusy(false);
    }
  };

  if (error)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={t('join_title')} close />
        <Empty emoji="🔍" title={error} action={<Button title={t('retry')} kind="secondary" onPress={load} />} />
      </View>
    );

  if (!preview)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Header title={t('join_title')} close />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
          <ActivityIndicator size="large" color={c.primary} />
          <Txt v="sub">{t('join_looking')}</Txt>
        </View>
      </View>
    );

  const { trip, alreadyMember, claimable } = preview;
  const needName = !profile && (choice === 'new' || choice === null);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title={t('join_title')} close />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Animated.View entering={FadeInDown.duration(400)}>
          <Card style={{ alignItems: 'center', paddingVertical: 24, gap: 10 }}>
            <View style={{ width: 72, height: 72, borderRadius: 24, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
              <Txt style={{ fontSize: 38 }}>{trip.emoji || '✈️'}</Txt>
            </View>
            <Txt v="h2" center>
              {trip.name}
            </Txt>
            <AvatarStack people={trip.participants} size={30} max={6} />
            <Txt v="caption">{t('group_members', { count: trip.participants.length })}</Txt>
          </Card>
        </Animated.View>

        {alreadyMember ? (
          <View style={{ marginTop: 24, gap: 12 }}>
            <Txt v="bodyStrong" center>
              {t('join_already')}
            </Txt>
            <Button
              title={t('join_open')}
              onPress={() => {
                router.dismissAll();
                router.push(`/group/${trip.id}`);
              }}
            />
          </View>
        ) : (
          <Animated.View entering={FadeInDown.delay(100).duration(400)}>
            {claimable.length > 0 && (
              <>
                <Txt v="h3" style={{ marginTop: 24, marginHorizontal: 4 }}>
                  {t('join_who_are_you')}
                </Txt>
                <Txt v="sub" style={{ marginTop: 4, marginBottom: 12, marginHorizontal: 4 }}>
                  {t('join_who_hint')}
                </Txt>
                <Card padded={false}>
                  {claimable.map((p, i) => (
                    <View key={p.id}>
                      {i > 0 && <Divider inset={64} />}
                      <ChoiceRow on={choice === p.id} onPress={() => setChoice(p.id)} left={<Avatar name={p.name} id={p.id} size={38} />} title={p.name} />
                    </View>
                  ))}
                  <Divider inset={64} />
                  <ChoiceRow
                    on={choice === 'new'}
                    onPress={() => setChoice('new')}
                    left={
                      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                        <UserPlus size={18} color={c.primary} />
                      </View>
                    }
                    title={t('join_new_member')}
                  />
                </Card>
              </>
            )}

            {needName && (
              <Field
                containerStyle={{ marginTop: 20 }}
                label={t('welcome_name_label')}
                placeholder={t('welcome_name_placeholder')}
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                maxLength={40}
              />
            )}

            <Button
              style={{ marginTop: 22 }}
              title={choice && choice !== 'new' ? t('join_as_new', { name: claimable.find((p) => p.id === choice)?.name ?? '' }) : t('join_button')}
              onPress={join}
              loading={busy}
              disabled={!choice || (needName && !name.trim())}
            />
          </Animated.View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ChoiceRow({ on, onPress, left, title }: { on: boolean; onPress: () => void; left: React.ReactNode; title: string }) {
  const { c } = useTheme();
  return (
    <Tap onPress={onPress} scale={0.99} accessibilityRole="radio" accessibilityState={{ selected: on }}>
      <Row style={{ padding: 14 }}>
        {left}
        <Txt v="bodyStrong" style={{ flex: 1 }}>
          {title}
        </Txt>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            borderWidth: 2,
            borderColor: on ? c.primary : c.line,
            backgroundColor: on ? c.primary : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {on && <Check size={14} color="#fff" strokeWidth={3} />}
        </View>
      </Row>
    </Tap>
  );
}
