import { Text, View } from 'react-native';
import { fmtTime } from '../src/lib/time';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import { Banner, Btn, Glass, Hud, Screen } from '../src/ui/kit';
import { useState } from 'react';

export default function Queue() {
  const { events, online, setOnline, syncQueue, guardById, siteById } = useStore();
  const pending = events.filter((e) => e.pending);
  const [msg, setMsg] = useState('');
  return (
    <Screen>
      <Banner tone={online ? 'ok' : 'warn'}>
        {online ? 'Đang online.' : 'Đang offline: lượt chấm lưu trên máy, tự gửi khi có mạng.'}
      </Banner>
      {msg ? <Banner tone="ok">{msg}</Banner> : null}
      <Hud style={{ marginBottom: 8 }}>{pending.length} lượt chờ gửi</Hud>
      {pending.map((e) => (
        <Glass key={e.id} style={{ marginBottom: 6 }}>
          <Text style={{ color: c.text, fontWeight: '600' }}>{guardById(e.guardId)?.name}</Text>
          <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>
            {e.kind === 'in' ? 'VÀO' : 'RA'} {fmtTime(e.at)} · {siteById(e.siteId)?.name}
          </Text>
        </Glass>
      ))}
      <View style={{ gap: 8, marginTop: 8 }}>
        <Btn
          label="Đồng bộ ngay"
          disabled={!online || pending.length === 0}
          onPress={() => setMsg(`Đã gửi ${syncQueue()} lượt.`)}
        />
        <Btn
          variant="ghost"
          label={online ? 'Giả lập mất mạng' : 'Giả lập có mạng lại'}
          onPress={() => {
            setOnline(!online);
            setMsg('');
          }}
        />
      </View>
    </Screen>
  );
}
