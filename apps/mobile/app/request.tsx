import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { checkRequestForm, REQUEST_TYPE_LABEL, workDateFor, type RequestType } from '../src/lib/request';
import { fmtDate } from '../src/lib/time';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import { Avatar, Banner, Btn, Chip, Field, Glass, Hud, Screen } from '../src/ui/kit';

/** Lập đơn giải trình khi ngày công đã khóa (quên chấm vào/ra, hoặc khác). */
export default function RequestForm() {
  const p = useLocalSearchParams<{ guardId: string; siteId: string; kind?: string }>();
  const router = useRouter();
  const { guardById, siteById, roster, now, createRequest } = useStore();
  const guard = guardById(p.guardId ?? '');
  const site = siteById(p.siteId ?? '');
  const [type, setType] = useState<RequestType>(p.kind === 'out' ? 'forgot_out' : 'forgot_in');
  const [inAt, setInAt] = useState('');
  const [outAt, setOutAt] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!guard || !site)
    return (
      <Screen>
        <Text style={{ color: c.text }}>Không tìm thấy dữ liệu.</Text>
      </Screen>
    );
  const workDate = workDateFor(site, now);

  if (done)
    return (
      <Screen>
        <Glass tone="ok" style={{ gap: 8, paddingVertical: 24 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>Đã gửi đơn giải trình</Text>
          <Text style={{ color: c.textDim, fontSize: 13 }}>
            Đơn chờ cấp duyệt xử lý. Theo dõi trạng thái ở mục "Đơn giải trình của tôi".
          </Text>
        </Glass>
        <Btn label="Xem đơn của tôi" style={{ marginTop: 16 }} onPress={() => router.replace('/requests')} />
        <Btn label="Xong" variant="ghost" style={{ marginTop: 8 }} onPress={() => router.back()} />
      </Screen>
    );

  return (
    <Screen>
      <Glass style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 14 }}>
        <Avatar name={guard.name} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontWeight: '700' }}>{guard.name}</Text>
          <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>
            {site.name} · ngày công {fmtDate(Date.parse(`${workDate}T00:00:00+07:00`))}
          </Text>
        </View>
      </Glass>
      <Banner tone="warn">
        Ngày công đã khóa nên không chấm trực tiếp được. Sửa công chỉ qua đơn giải trình được duyệt và có nhật
        ký vết.
      </Banner>
      <Hud style={{ marginBottom: 8 }}>Loại đơn</Hud>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        {(['forgot_in', 'forgot_out', 'other'] as const).map((t) => (
          <Chip
            key={t}
            label={REQUEST_TYPE_LABEL[t] ?? t}
            tone="accent"
            active={t === type}
            onPress={() => setType(t)}
          />
        ))}
      </View>
      {type !== 'forgot_out' ? (
        <Field
          label="Giờ vào đề xuất (HH:mm)"
          value={inAt}
          onChangeText={setInAt}
          placeholder="vd. 07:00"
          keyboardType="numbers-and-punctuation"
        />
      ) : null}
      {type !== 'forgot_in' ? (
        <Field
          label="Giờ ra đề xuất (HH:mm)"
          value={outAt}
          onChangeText={setOutAt}
          placeholder="vd. 19:00"
          keyboardType="numbers-and-punctuation"
        />
      ) : null}
      <Field
        label="Lý do"
        value={reason}
        onChangeText={setReason}
        placeholder="vd. Điện thoại hết pin, quên chấm vào ca"
        multiline
      />
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <Btn
        label={busy ? 'Đang gửi…' : 'Gửi đơn giải trình'}
        disabled={busy}
        onPress={async () => {
          const f = checkRequestForm({
            type,
            inAt: type === 'forgot_out' ? '' : inAt,
            outAt: type === 'forgot_in' ? '' : outAt,
            reason,
            site,
            workDate,
          });
          if (!f.ok) return setError(f.error);
          setBusy(true);
          setError('');
          const r = await createRequest({
            guardId: guard.id,
            workDate,
            rosterEntryId: roster.find((x) => x.siteId === site.id && x.guardId === guard.id)?.rosterEntryId,
            type,
            proposed: f.proposed ?? {},
            reason,
          });
          setBusy(false);
          if (r.ok) setDone(true);
          else setError(r.error);
        }}
      />
    </Screen>
  );
}
