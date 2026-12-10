import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { guardState } from '../src/lib/roster';
import { guardByToken, parseQrToken } from '../src/lib/qr';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import { Avatar, Banner, Btn, Glass, Hud, Screen } from '../src/ui/kit';

/** Quét thẻ QR bằng camera thật. Không có camera/quyền thì chọn thẻ từ danh sách (giả lập). */
export default function Scan() {
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  const router = useRouter();
  const { roster, events, now, siteById, guardById } = useStore();
  const [perm, ask] = useCameraPermissions();
  const [msg, setMsg] = useState<{ tone: 'bad' | 'warn'; text: string } | null>(null);
  const lock = useRef(false);
  const site = siteById(siteId ?? '');
  if (!site) return null;
  const entries = roster.filter((r) => r.siteId === site.id);
  const pending = entries.filter((r) => {
    const s = guardState(site, r.guardId, events, now).state;
    return s === 'absent' || s === 'waiting';
  });

  const open = (guardId: string, postId: string) =>
    router.replace({ pathname: '/checkin', params: { guardId, siteId: site.id, postId, method: 'qr' } });

  const onScan = ({ data }: { data: string }) => {
    if (lock.current) return;
    const token = parseQrToken(data);
    const guard = token
      ? guardByToken(
          entries.map((e) => guardById(e.guardId)).filter((g) => !!g),
          token,
        )
      : undefined;
    lock.current = true;
    setTimeout(() => (lock.current = false), 1800); // chống quét lặp cùng một thẻ
    if (!token) return setMsg({ tone: 'bad', text: 'Mã QR không phải thẻ Sao Vàng.' });
    if (!guard)
      return setMsg({
        tone: 'warn',
        text: 'Thẻ này không có trong danh sách ca. Dùng "Người ngoài DS" để điều động.',
      });
    const entry = entries.find((e) => e.guardId === guard.id);
    if (!entry) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    open(guard.id, entry.postId);
  };

  return (
    <Screen>
      {perm?.granted ? (
        <View
          style={{
            height: 260,
            marginBottom: 12,
            borderRadius: 4,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: c.accent,
          }}
        >
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={onScan}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 40,
              left: '50%',
              marginLeft: -90,
              width: 180,
              height: 180,
              borderWidth: 2,
              borderColor: c.accentHi,
              opacity: 0.8,
            }}
          />
        </View>
      ) : (
        <Glass style={{ marginBottom: 12, gap: 8 }}>
          <Text style={{ color: c.textDim, fontSize: 13 }}>
            {perm && !perm.canAskAgain
              ? 'Chưa cấp quyền camera. Bật trong Cài đặt của máy.'
              : 'Cần quyền camera để quét thẻ QR.'}
          </Text>
          {perm?.canAskAgain !== false ? (
            <Btn
              label="Cấp quyền camera"
              onPress={() => {
                ask().catch(() =>
                  setMsg({ tone: 'warn', text: 'Thiết bị không có camera. Chọn thẻ ở danh sách bên dưới.' }),
                );
              }}
            />
          ) : null}
        </Glass>
      )}
      {msg ? <Banner tone={msg.tone}>{msg.text}</Banner> : null}
      <Hud style={{ marginBottom: 8 }}>Không quét được? Chọn thẻ</Hud>
      {pending.length === 0 ? <Banner tone="ok">Mọi người trong ca đã vào.</Banner> : null}
      {pending.map((r) => {
        const g = guardById(r.guardId);
        if (!g) return null;
        return (
          <Glass
            key={g.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}
            onPress={() => open(g.id, r.postId)}
          >
            <Avatar name={g.name} />
            <View>
              <Text style={{ color: c.text, fontWeight: '600' }}>{g.name}</Text>
              <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>{g.code}</Text>
            </View>
          </Glass>
        );
      })}
    </Screen>
  );
}
