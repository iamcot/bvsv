import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { guardState } from '../src/lib/roster';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import { Avatar, Banner, Glass, Hud, Screen } from '../src/ui/kit';

/** Giả lập quét QR: chưa có camera, chạm vào một thẻ để mô phỏng quét thẻ đó. */
export default function Scan() {
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  const router = useRouter();
  const { roster, events, now, siteById, guardById } = useStore();
  const site = siteById(siteId ?? '');
  if (!site) return null;
  const pending = roster
    .filter((r) => r.siteId === site.id)
    .filter((r) => {
      const s = guardState(site, r.guardId, events, now).state;
      return s === 'absent' || s === 'waiting';
    });

  return (
    <Screen>
      <View
        style={{
          height: 220,
          borderWidth: 1,
          borderColor: c.accent,
          borderRadius: 4,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#0c0a06',
          marginBottom: 16,
        }}
      >
        <View style={{ width: 140, height: 140, borderWidth: 2, borderColor: c.accentHi, opacity: 0.7 }} />
        <Text
          style={{ position: 'absolute', bottom: 10, color: c.textMute, fontFamily: font.mono, fontSize: 11 }}
        >
          KHUNG QUÉT (camera thật gắn ở bước sau)
        </Text>
      </View>
      <Hud style={{ marginBottom: 8 }}>Giả lập: chạm thẻ để quét</Hud>
      {pending.length === 0 ? <Banner tone="ok">Mọi người trong ca đã vào.</Banner> : null}
      {pending.map((r) => {
        const g = guardById(r.guardId);
        if (!g) return null;
        return (
          <Glass
            key={g.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}
            onPress={() =>
              router.replace({
                pathname: '/checkin',
                params: { guardId: g.id, siteId: site.id, postId: r.postId, method: 'qr' },
              })
            }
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
