import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ClipboardPaste, QrCode, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, View } from 'react-native';

import { useT } from '@/lib/i18n';
import { extractCode } from '@/lib/invite';
import { useTheme } from '@/lib/theme';
import { Button, Field, Header, IconButton, Txt, haptic } from '@/ui/kit';

export default function Join() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { c } = useTheme();
  const { t } = useT();
  const [text, setText] = useState('');
  const [scanning, setScanning] = useState(false);
  const [perm, requestPerm] = useCameraPermissions();
  const handled = useRef(false);

  // legacy deep link: travelsplit://join?code=XXXX
  if (params.code) return <Redirect href={`/join/${params.code}`} />;

  const code = extractCode(text);
  const go = (c?: string | null) => {
    const v = c ?? code;
    if (!v) return;
    router.replace(`/join/${v}`);
  };

  const startScan = async () => {
    if (!perm?.granted) {
      const r = await requestPerm();
      if (!r.granted) {
        if (!r.canAskAgain) Linking.openSettings();
        return;
      }
    }
    handled.current = false;
    setScanning(true);
  };

  const paste = async () => {
    const v = await Clipboard.getStringAsync();
    if (v) setText(v);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title={t('join_title')} close />
      {scanning ? (
        <View style={{ flex: 1, margin: 16, borderRadius: 28, overflow: 'hidden', backgroundColor: '#000' }}>
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => {
              if (handled.current) return;
              const found = extractCode(data);
              if (found) {
                handled.current = true;
                haptic.success();
                go(found);
              }
            }}
          />
          <View pointerEvents="none" style={{ position: 'absolute', top: '25%', left: '15%', right: '15%', aspectRatio: 1, borderWidth: 3, borderColor: '#fff', borderRadius: 28, opacity: 0.85 }} />
          <View style={{ position: 'absolute', top: 14, end: 14 }}>
            <IconButton label={t('close')} tone="soft" icon={<X size={20} color={c.text} />} onPress={() => setScanning(false)} />
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, padding: 20, gap: 14 }}>
          <Txt v="sub">{t('join_sub')}</Txt>
          <Field
            placeholder={t('join_code_placeholder')}
            value={text}
            onChangeText={setText}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus
            returnKeyType="go"
            onSubmitEditing={() => go()}
            prefix={undefined}
          />
          <Button title={t('join_find')} onPress={() => go()} disabled={!code} />
          <Button title={t('join_scan_qr')} kind="secondary" icon={<QrCode size={20} color={c.primary} />} onPress={startScan} />
          <Button title={t('paste')} kind="ghost" icon={<ClipboardPaste size={18} color={c.primary} />} onPress={paste} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
