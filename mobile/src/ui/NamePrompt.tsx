import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable } from 'react-native';

import { useT } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';

import { Button, Field, Row, Txt } from './kit';

/** Small dialog with one text field (Android has no Alert.prompt). */
export function NamePrompt({ title, initial, onSave, onClose }: { title: string; initial: string; onSave: (v: string) => void; onClose: () => void }) {
  const { c } = useTheme();
  const { t, rtl } = useT();
  const [text, setText] = useState(initial);
  const save = () => text.trim() && onSave(text.trim());
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr' }}>
        <Pressable accessible={false} style={{ flex: 1, backgroundColor: c.overlay, justifyContent: 'center', padding: 24 }} onPress={onClose}>
          <Pressable accessible={false} style={{ backgroundColor: c.surface, borderRadius: 24, padding: 18, gap: 14 }}>
            <Txt v="h3">{title}</Txt>
            <Field value={text} onChangeText={setText} autoFocus selectTextOnFocus autoCapitalize="words" maxLength={40} returnKeyType="done" onSubmitEditing={save} accessibilityLabel={title} />
            <Row gap={8}>
              <Button small kind="ghost" title={t('cancel')} onPress={onClose} style={{ flex: 1 }} />
              <Button small title={t('save')} onPress={save} disabled={!text.trim()} style={{ flex: 1 }} />
            </Row>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
