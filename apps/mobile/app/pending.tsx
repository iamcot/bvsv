import { useState } from 'react';
import { Text, View } from 'react-native';
import { Hourglass } from 'lucide-react-native';
import { useStore } from '../src/store';
import { c } from '../src/theme';
import { Banner, Btn, Glass, Hud, Screen } from '../src/ui/kit';

/** Tài khoản tự đăng ký chưa có vai trò: chờ quản lý cấp quyền. */
export default function Pending() {
  const { user, recheckAccess, logout, access } = useStore();
  const [msg, setMsg] = useState('');
  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: 56, marginBottom: 24 }}>
        <Hourglass size={48} color={c.accent} />
        <Hud style={{ marginTop: 12 }}>Tài khoản {user?.name}</Hud>
        <Text style={{ color: c.text, fontSize: 20, fontWeight: '800', marginTop: 8 }}>
          Đang chờ quản lý cấp quyền
        </Text>
      </View>
      <Glass style={{ gap: 8 }}>
        <Text style={{ color: c.textDim, fontSize: 13 }}>
          Bạn đã đăng ký thành công nhưng chưa được gán vai trò nên chưa dùng được các chức năng chấm công.
          Hãy báo quản lý trực tiếp cấp quyền, rồi bấm "Kiểm tra lại".
        </Text>
      </Glass>
      {msg && access === 'pending' ? <Banner tone="warn">{msg}</Banner> : null}
      <View style={{ gap: 8, marginTop: 16 }}>
        <Btn
          label="Kiểm tra lại"
          onPress={async () => {
            await recheckAccess();
            setMsg('Vẫn chưa được cấp quyền.');
          }}
        />
        <Btn variant="ghost" label="Đăng xuất" onPress={() => void logout()} />
      </View>
    </Screen>
  );
}
