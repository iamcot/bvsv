import { useState } from 'react';
import { Text, View } from 'react-native';
import { Star } from 'lucide-react-native';
import { useStore } from '../src/store';
import { checkRegister } from '../src/lib/register';
import { DEMO_LOGIN } from '../src/data/mock';
import { Banner, Btn, Field, Glass, Hud, Screen } from '../src/ui/kit';
import { c, font } from '../src/theme';

export default function Login() {
  const { login, mockMode, register } = useStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [cccd, setCccd] = useState('');
  const [phone, setPhone] = useState('');
  const [again, setAgain] = useState('');
  const [notice, setNotice] = useState('');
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

  const submitRegister = async () => {
    if (busy) return;
    const chk = checkRegister({ cccd, phone, password, again });
    if (!chk.ok) return setError(chk.error);
    setBusy(true);
    setError('');
    const r = await register(cccd, phone, password);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setUsername(r.username);
    setPassword('');
    setAgain('');
    setNotice(
      'Đăng ký thành công. Đăng nhập bằng số điện thoại và mật khẩu vừa đặt. Tài khoản cần quản lý cấp quyền trước khi dùng.',
    );
    setMode('login');
  };

  if (mode === 'register')
    return (
      <Screen>
        <View style={{ alignItems: 'center', marginTop: 32, marginBottom: 20 }}>
          <Star size={44} color={c.accent} fill={c.accent} />
          <Text style={{ color: c.text, fontSize: 20, fontWeight: '800', marginTop: 10 }}>
            Đăng ký tài khoản
          </Text>
          <Hud style={{ marginTop: 4 }}>Nhân viên đã có hồ sơ trong hệ thống</Hud>
        </View>
        <Glass>
          {error ? <Banner tone="bad">{error}</Banner> : null}
          <Field label="Số CCCD (12 số)" value={cccd} onChangeText={setCccd} keyboardType="number-pad" />
          <Field label="Số điện thoại" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Field
            label="Mật khẩu (ít nhất 8 ký tự)"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />
          <Field
            label="Nhập lại mật khẩu"
            value={again}
            onChangeText={setAgain}
            secureTextEntry
            onSubmitEditing={submitRegister}
          />
          <Btn label={busy ? 'Đang đăng ký…' : 'Đăng ký'} disabled={busy} onPress={submitRegister} />
        </Glass>
        <Btn
          variant="ghost"
          label="Đã có tài khoản? Đăng nhập"
          style={{ marginTop: 16 }}
          onPress={() => {
            setError('');
            setMode('login');
          }}
        />
      </Screen>
    );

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
        {notice ? <Banner tone="ok">{notice}</Banner> : null}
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
      {!mockMode ? (
        <Btn
          variant="ghost"
          label="Chưa có tài khoản? Đăng ký"
          style={{ marginTop: 16 }}
          onPress={() => {
            setError('');
            setNotice('');
            setMode('register');
          }}
        />
      ) : null}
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
