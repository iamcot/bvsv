import { useState } from 'react';
import { Text } from 'react-native';
import { checkNewPassword } from '../src/lib/password';
import { useStore } from '../src/store';
import { c } from '../src/theme';
import { Banner, Btn, Field, Glass, Hud, Screen } from '../src/ui/kit';

/** Màn bắt buộc đổi mật khẩu (đăng nhập lần đầu hoặc sau khi quản trị đặt lại). */
export default function ChangePassword() {
  const { changePassword, logout } = useStore();
  const [oldPassword, setOld] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const chk = checkNewPassword(oldPassword, next, again);
    if (!chk.ok) return setError(chk.error);
    setBusy(true);
    setError('');
    const r = await changePassword(oldPassword, next);
    setBusy(false);
    if (!r.ok) setError(r.error);
  };

  return (
    <Screen>
      <Hud style={{ marginTop: 24, marginBottom: 8 }}>Bắt buộc</Hud>
      <Text style={{ color: c.text, fontSize: 20, fontWeight: '800', marginBottom: 6 }}>
        Đổi mật khẩu để tiếp tục
      </Text>
      <Text style={{ color: c.textDim, fontSize: 13, marginBottom: 16 }}>
        Mật khẩu hiện tại là mật khẩu tạm do quản trị cấp. Hãy đặt mật khẩu mới (ít nhất 8 ký tự, khác mật
        khẩu cũ).
      </Text>
      <Glass>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        <Field label="Mật khẩu hiện tại" value={oldPassword} onChangeText={setOld} secureTextEntry />
        <Field label="Mật khẩu mới" value={next} onChangeText={setNext} secureTextEntry />
        <Field
          label="Nhập lại mật khẩu mới"
          value={again}
          onChangeText={setAgain}
          secureTextEntry
          onSubmitEditing={submit}
        />
        <Btn label={busy ? 'Đang đổi…' : 'Đổi mật khẩu'} disabled={busy} onPress={submit} />
      </Glass>
      <Btn variant="ghost" label="Đăng xuất" style={{ marginTop: 16 }} onPress={() => void logout()} />
    </Screen>
  );
}
