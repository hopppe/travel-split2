import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { CalendarDays } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';

import { shortDate } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

import { Chip, Row, Tap, Txt } from './kit';

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export function DateField({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const { c, dark } = useTheme();
  const { t, lang } = useT();
  const [open, setOpen] = useState(false);
  const today = new Date();
  const yest = new Date(Date.now() - 86400e3);
  const custom = !sameDay(value, today) && !sameDay(value, yest);

  const pick = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value, mode: 'date', maximumDate: new Date(Date.now() + 86400e3 * 365), onChange: (_e, d) => d && onChange(withNoon(d)) });
    } else setOpen(true);
  };

  return (
    <>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Chip label={t('today')} active={sameDay(value, today)} onPress={() => onChange(withNoon(today))} />
        <Chip label={t('yesterday')} active={sameDay(value, yest)} onPress={() => onChange(withNoon(yest))} />
        <Chip
          label={custom ? shortDate(value, lang) : '…'}
          active={custom}
          onPress={pick}
          icon={<CalendarDays size={16} color={custom ? c.onPrimary : c.text2} />}
        />
      </Row>
      {Platform.OS === 'ios' && (
        <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable style={{ flex: 1, backgroundColor: c.overlay, justifyContent: 'center', padding: 20 }} onPress={() => setOpen(false)}>
            <Pressable style={{ backgroundColor: c.surface, borderRadius: 24, padding: 12 }}>
              <DateTimePicker
                value={value}
                mode="date"
                display="inline"
                themeVariant={dark ? 'dark' : 'light'}
                accentColor={c.primary}
                locale={lang === 'ar' ? 'ar' : 'en'}
                onChange={(_e, d) => d && onChange(withNoon(d))}
              />
              <View style={{ alignItems: 'flex-end', padding: 8 }}>
                <Tap onPress={() => setOpen(false)}>
                  <Txt v="bodyStrong" color={c.primary}>
                    {t('done')}
                  </Txt>
                </Tap>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </>
  );
}

function withNoon(d: Date) {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  return x;
}
