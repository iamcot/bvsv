import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { fmtTime } from '../../src/lib/time';
import { useStore } from '../../src/store';
import { c } from '../../src/theme';
import { Banner, Btn, Chip, Field, Glass, Hud, Screen } from '../../src/ui/kit';

export default function Alerts() {
  const router = useRouter();
  const {
    alerts,
    ackAlert,
    resolveAlert,
    siteById,
    reloadAlerts,
    unreadNotifications,
    markNotificationsRead,
  } = useStore();
  useFocusEffect(
    useCallback(() => {
      void reloadAlerts().then(markNotificationsRead);
    }, [reloadAlerts, markNotificationsRead]),
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const sorted = [...alerts].sort(
    (a, b) =>
      Number(a.status === 'resolved') - Number(b.status === 'resolved') ||
      Number(b.severity === 'bad') - Number(a.severity === 'bad') ||
      b.at - a.at,
  );

  return (
    <Screen>
      <Hud style={{ marginBottom: 8 }}>
        Cảnh báo · {alerts.filter((a) => a.status !== 'resolved').length} chưa đóng
      </Hud>
      {unreadNotifications > 0 ? (
        <Banner tone="warn">{unreadNotifications} thông báo mới về cảnh báo của bạn.</Banner>
      ) : null}
      {sorted.length === 0 ? <Banner tone="ok">Không có cảnh báo nào đang mở.</Banner> : null}
      {sorted.map((a) => {
        const site = siteById(a.siteId);
        const open = openId === a.id;
        const tone = a.status === 'resolved' ? undefined : a.severity;
        return (
          <Glass
            key={a.id}
            tone={tone}
            style={{ marginBottom: 10, gap: 6 }}
            onPress={() => {
              setOpenId(open ? null : a.id);
              setError('');
              setReason('');
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 15, flex: 1 }}>{a.title}</Text>
              <Chip
                label={a.status === 'open' ? 'MỚI' : a.status === 'acknowledged' ? 'ĐÃ NHẬN' : 'ĐÃ ĐÓNG'}
                tone={a.status === 'open' ? a.severity : a.status === 'resolved' ? 'ok' : 'idle'}
              />
            </View>
            <Text style={{ color: c.textDim, fontSize: 13 }}>{a.detail}</Text>
            <Text style={{ color: c.textMute, fontSize: 11 }}>
              {fmtTime(a.at)} · {site?.code}
              {a.level && a.level > 1 ? ` · đã leo thang cấp ${a.level}` : ''}
            </Text>
            {a.resolution ? <Text style={{ color: c.ok, fontSize: 12 }}>Đóng: {a.resolution}</Text> : null}
            {open && a.status !== 'resolved' ? (
              <View style={{ gap: 8, marginTop: 6 }}>
                {error ? <Banner tone="bad">{error}</Banner> : null}
                {a.status === 'open' ? (
                  <Btn
                    variant="ghost"
                    label="Nhận xử lý"
                    onPress={async () => {
                      const r = await ackAlert(a.id);
                      setError(r.ok ? '' : r.error);
                    }}
                  />
                ) : null}
                {a.kind === 'post_gap' ? (
                  <Btn
                    label="Điều người thay"
                    onPress={() =>
                      router.push({
                        pathname: '/dispatch',
                        params: { siteId: a.siteId, postId: a.postId, alertId: a.id },
                      })
                    }
                  />
                ) : null}
                <Field
                  label="Lý do đóng"
                  value={reason}
                  onChangeText={setReason}
                  placeholder="vd. Đã điều anh Nam sang thay"
                />
                <Btn
                  variant="ghost"
                  label="Đóng cảnh báo"
                  onPress={async () => {
                    if (reason.trim().length < 5) return setError('Nhập lý do đóng (ít nhất 5 ký tự).');
                    const r = await resolveAlert(a.id, reason.trim());
                    if (r.ok) setOpenId(null);
                    else setError(r.error);
                  }}
                />
              </View>
            ) : null}
          </Glass>
        );
      })}
    </Screen>
  );
}
