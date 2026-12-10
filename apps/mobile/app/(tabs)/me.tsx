import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { MANUAL_LIMIT_PER_MONTH } from '../../src/lib/rules';
import { useStore } from '../../src/store';
import { c, font } from '../../src/theme';
import { Avatar, Btn, Chip, Glass, Hud, Kpi, Screen } from '../../src/ui/kit';

export default function Me() {
  const router = useRouter();
  const { user, logout, mockMode, dataMocked, requests, manualUsed, pendingCount, online, dispatches } =
    useStore();
  if (!user) return null;
  return (
    <Screen>
      <Glass style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 14 }}>
        <Avatar name={user.name} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{user.name}</Text>
          <Text style={{ color: c.textDim, fontSize: 12 }}>
            {user.title} · {user.branch}
          </Text>
          <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>{user.phone}</Text>
        </View>
        <Chip label={online ? 'ONLINE' : 'OFFLINE'} tone={online ? 'ok' : 'warn'} />
      </Glass>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
        <Kpi
          label="Chọn tay/tháng"
          value={`${manualUsed}/${MANUAL_LIMIT_PER_MONTH}`}
          tone={manualUsed >= MANUAL_LIMIT_PER_MONTH ? 'bad' : undefined}
        />
        <Kpi label="Chờ gửi" value={pendingCount} tone={pendingCount ? 'warn' : undefined} />
      </View>
      <Hud style={{ marginBottom: 8 }}>Công cụ</Hud>
      <View style={{ gap: 8 }}>
        <Btn
          variant="ghost"
          label={`Lệnh điều động (${dispatches.length})`}
          onPress={() => router.push('/dispatches')}
        />
        <Btn
          variant="ghost"
          label={`Đơn giải trình của tôi (${requests.filter((r) => r.status === 'pending').length} chờ duyệt)`}
          onPress={() => router.push('/requests')}
        />
        <Btn variant="ghost" label="Hàng đợi offline" onPress={() => router.push('/queue')} />
        <Btn variant="danger" label="Đăng xuất" onPress={logout} />
      </View>
      <Text style={{ color: c.textMute, fontSize: 11, marginTop: 16, fontFamily: font.mono }}>
        {mockMode
          ? 'Bản dùng thử · đăng nhập và dữ liệu giả'
          : dataMocked
            ? 'Đã đăng nhập qua API · ca/quân số còn dữ liệu giả'
            : 'Đang dùng dữ liệu thật từ máy chủ'}{' '}
        · giờ mô phỏng 10/12/2026
      </Text>
    </Screen>
  );
}
