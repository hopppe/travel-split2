import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { Copy, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { shareUrl } from '@/lib/firebase';
import { useT } from '@/lib/i18n';
import { useTrip } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import { Button, Card, Empty, Header, Row, Screen, Tap, Txt, haptic } from '@/ui/kit';

export default function Invite() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const trip = useTrip(id);
  const { c } = useTheme();
  const { t } = useT();
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  if (!trip) return <Empty emoji="🫥" title={t('error_not_found')} />;
  const url = shareUrl(trip.inviteCode);

  const copy = async (what: 'link' | 'code') => {
    await Clipboard.setStringAsync(what === 'link' ? url : trip.inviteCode);
    haptic.success();
    setCopied(what);
    setTimeout(() => setCopied(null), 1600);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Header title={t('invite_title')} close />
      <Screen>
        <Txt v="sub" center style={{ marginHorizontal: 20 }}>
          {t('invite_sub', { group: trip.name })}
        </Txt>
        <Card style={{ alignItems: 'center', marginTop: 20, paddingVertical: 28, gap: 14 }}>
          <View style={{ padding: 14, backgroundColor: '#fff', borderRadius: 20 }}>
            <QRCode value={url} size={200} color="#0E1020" backgroundColor="#fff" />
          </View>
          <Txt v="caption">{t('invite_qr_hint')}</Txt>
        </Card>

        <Tap onPress={() => copy('code')} style={{ marginTop: 16 }}>
          <Card>
            <Row>
              <View style={{ flex: 1 }}>
                <Txt v="label">{t('invite_code')}</Txt>
                <Txt v="title" style={{ letterSpacing: 4, marginTop: 4 }} selectable>
                  {trip.inviteCode}
                </Txt>
              </View>
              <Txt v="sub" color={c.primary} style={{ fontWeight: '700' }}>
                {copied === 'code' ? t('copied') : <Copy size={20} color={c.primary} />}
              </Txt>
            </Row>
          </Card>
        </Tap>

        <Button
          style={{ marginTop: 20 }}
          title={t('invite_share')}
          icon={<Share2 size={20} color="#fff" />}
          onPress={() => Share.share({ message: t('invite_message', { group: trip.name, link: url }) }).catch(() => {})}
        />
        <Button style={{ marginTop: 10 }} kind="secondary" title={copied === 'link' ? t('copied') : t('invite_copy_link')} icon={<Copy size={18} color={c.primary} />} onPress={() => copy('link')} />
      </Screen>
    </View>
  );
}
