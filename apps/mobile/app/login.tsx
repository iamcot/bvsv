import { useState } from 'react';
import { Text, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { useStore } from '../src/store';
import { DEMO_LOGIN } from '../src/data/mock';
import { Banner, Btn, Field, Glass, Hud, Screen } from '../src/ui/kit';
import { c, font } from '../src/theme';

export default function Login() {
  const { login, mockMode } = useStore();
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    const r = await login(username, password);
    setBusy(false);
    if (!r.ok) setError(r.error);
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: 48, marginBottom: 32 }}>
        <Star size={56} color={c.accent} fill={c.accent} />
        <Text style={{ color: c.text, fontSize: 22, fontWeight: '800', marginTop: 12, letterSpacing: 2 }}>
          SAO VÀNG
        </Text>
        <Hud style={{ marginTop: 4 }}>Chấm công · Cán bộ chỉ huy</Hud>
      </View>
      <Glass>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        <Field
          label="Tên đăng nhập"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="vd. quang.tm"
        />
        <Field
          label="Mật khẩu"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••"
          onSubmitEditing={submit}
        />
        <Btn label={busy ? 'Đang đăng nhập…' : 'Đăng nhập'} disabled={busy} onPress={submit} />
      </Glass>
      {mockMode ? (
        <View style={{ marginTop: 16 }}>
          <Hud>Bản dùng thử · dữ liệu giả</Hud>
          <Text style={{ color: c.textDim, fontFamily: font.mono, fontSize: 12, marginTop: 6 }}>
            {DEMO_LOGIN.username} / {DEMO_LOGIN.password}
          </Text>
          <Btn
            variant="ghost"
            label="Điền tài khoản dùng thử"
            style={{ marginTop: 12 }}
            onPress={() => {
              setUsername(DEMO_LOGIN.username);
              setPassword(DEMO_LOGIN.password);
            }}
          />
        </View>
      ) : null}
    </Screen>
  );
}
