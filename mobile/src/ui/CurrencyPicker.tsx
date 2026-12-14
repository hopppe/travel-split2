import { Check, Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CURRENCIES, currencyInfo } from '@/lib/currency';
import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

import { Divider, Field, Row, Tap, Txt } from './kit';

export function CurrencyPill({ code, onPress }: { code: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Tap onPress={onPress} style={{ paddingHorizontal: 12, height: 36, borderRadius: 18, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
      <Txt v="sub" color={c.primary} style={{ fontWeight: '800' }}>
        {code} ▾
      </Txt>
    </Tap>
  );
}

export function CurrencyPicker({ visible, value, onClose, onPick, recent = [], title }: { visible: boolean; value: string; onClose: () => void; onPick: (code: string) => void; recent?: string[]; title?: string }) {
  const { c } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const filtered = s ? CURRENCIES.filter((x) => x.code.toLowerCase().includes(s) || x.name.toLowerCase().includes(s)) : CURRENCIES;
    if (s) return filtered;
    const top = [...new Set([value, ...recent])].filter(Boolean).map(currencyInfo);
    return [...top, ...filtered.filter((x) => !top.some((y) => y.code === x.code))];
  }, [q, value, recent]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: 16 }}>
        <Row style={{ paddingHorizontal: 16, justifyContent: 'space-between', marginBottom: 12 }}>
          <Txt v="h2">{title ?? t('currency')}</Txt>
          <Tap onPress={onClose}>
            <Txt v="bodyStrong" color={c.primary}>
              {t('done')}
            </Txt>
          </Tap>
        </Row>
        <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
          <Field placeholder={t('search')} value={q} onChangeText={setQ} autoCorrect={false} prefix={<Search size={18} color={c.text3} />} />
        </View>
        <FlatList
          data={list}
          keyExtractor={(x) => x.code}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
          ItemSeparatorComponent={() => <Divider inset={72} />}
          renderItem={({ item }) => (
            <Tap
              scale={0.99}
              onPress={() => {
                onPick(item.code);
                onClose();
                setQ('');
              }}
            >
              <Row style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt v="sub" style={{ fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit>
                    {item.symbol}
                  </Txt>
                </View>
                <View style={{ flex: 1 }}>
                  <Txt v="bodyStrong">{item.code}</Txt>
                  <Txt v="caption">{item.name}</Txt>
                </View>
                {item.code === value && <Check size={20} color={c.primary} />}
              </Row>
            </Tap>
          )}
        />
      </View>
    </Modal>
  );
}
