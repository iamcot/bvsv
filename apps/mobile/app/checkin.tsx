import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { CheckCircle2 } from 'lucide-react-native';
import { guardState } from '../src/lib/roster';
import { MANUAL_LIMIT_PER_MONTH } from '../src/lib/rules';
import { fmtTime } from '../src/lib/time';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import type { AttendanceEvent } from '../src/types';
import { Avatar, Banner, Btn, Chip, Field, Glass, Hud, Screen } from '../src/ui/kit';
import { PhotoCapture } from '../src/ui/PhotoCapture';

type Method = 'qr' | 'manual';

export default function CheckIn() {
  const p = useLocalSearchParams<{ guardId: string; siteId: string; postId?: string; method?: string }>();
  const router = useRouter();
  const { guardById, siteById, events, now, checkIn, manualUsed } = useStore();
  const guard = guardById(p.guardId ?? '');
  const site = siteById(p.siteId ?? '');
  const [method, setMethod] = useState<Method>(p.method === 'manual' ? 'manual' : 'qr');
  const [photo, setPhoto] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState('');
  const [done, setDone] = useState<AttendanceEvent | null>(null);

  if (!guard || !site)
    return (
      <Screen>
        <Text style={{ color: c.text }}>Không tìm thấy dữ liệu.</Text>
      </Screen>
    );
  const st = guardState(site, guard.id, events, now);
  const isIn = st.state === 'in' || st.state === 'late';

  const submit = async (kind: 'in' | 'out') => {
    if (busy) return;
    setBusy(true);
    const r = await checkIn({
      guardId: guard.id,
      siteId: site.id,
      postId: p.postId ?? null,
      method: kind === 'out' ? 'qr' : method,
      kind,
      reason: method === 'manual' ? reason : undefined,
      photo: kind === 'in' && method === 'qr' ? (photo ?? undefined) : undefined,
    });
    setBusy(false);
    if (r.ok) {
      setError('');
      setDone(r.event);
    } else {
      setError(r.error);
      setErrorCode(r.code ?? '');
    }
  };

  if (done) {
    return (
      <Screen>
        <Glass tone="ok" style={{ alignItems: 'center', paddingVertical: 28, gap: 8 }}>
          <CheckCircle2 size={56} color={c.ok} />
          <Avatar name={guard.name} size={56} tone={c.ok} />
          <Text style={{ color: c.text, fontSize: 20, fontWeight: '800' }}>{guard.name}</Text>
          <Text style={{ color: c.ok, fontFamily: font.mono, fontSize: 14 }}>
            {done.pending ? 'ĐÃ LƯU TRÊN MÁY · CHỜ GỬI' : done.kind === 'in' ? 'ĐÃ VÀO CA' : 'ĐÃ RA CA'} ·{' '}
            {fmtTime(done.at)}
          </Text>
          <Text style={{ color: c.textDim, fontSize: 12 }}>
            {site.name}
            {done.pending ? ' · chờ đồng bộ' : ''}
            {done.flagged ? ' · gắn cờ để hậu kiểm' : ''}
          </Text>
        </Glass>
        <Btn label="Xong" style={{ marginTop: 16 }} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Glass style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 16 }}>
        <Avatar name={guard.name} size={48} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{guard.name}</Text>
          <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>
            {guard.code} · {guard.level}
          </Text>
          <Text style={{ color: c.textDim, fontSize: 12 }}>{site.name}</Text>
        </View>
        {st.state === 'in' || st.state === 'late' ? (
          <Chip label={`VÀO ${fmtTime(st.inAt ?? 0)}`} tone="ok" />
        ) : null}
      </Glass>

      {error ? <Banner tone="bad">{error}</Banner> : null}
      {errorCode === 'locked' ? (
        <Btn
          variant="ghost"
          label="Lập đơn giải trình"
          style={{ marginBottom: 12 }}
          onPress={() =>
            router.push({
              pathname: '/request',
              params: { guardId: guard.id, siteId: site.id, kind: isIn ? 'out' : 'in' },
            })
          }
        />
      ) : null}

      {isIn ? (
        <>
          <Hud style={{ marginBottom: 8 }}>Giao ca / ra ca</Hud>
          <Btn label="Xác nhận chấm RA" onPress={() => submit('out')} />
          <Text style={{ color: c.textMute, fontSize: 12, marginTop: 8 }}>
            Ca 24h: chấm ra người cũ rồi chấm vào người mới từ danh sách.
          </Text>
        </>
      ) : st.state === 'out' ? (
        <Banner tone="ok">Đã chấm ra lúc {fmtTime(st.outAt ?? 0)}.</Banner>
      ) : (
        <>
          <Hud style={{ marginBottom: 8 }}>Phương thức</Hud>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            <Chip label="KHUÔN MẶT · SẮP CÓ" tone="idle" />
            <Chip label="QR + ẢNH" tone="accent" active={method === 'qr'} onPress={() => setMethod('qr')} />
            <Chip
              label="CHỌN TAY"
              tone="warn"
              active={method === 'manual'}
              onPress={() => setMethod('manual')}
            />
          </View>

          {method === 'qr' ? (
            <>
              <Text style={{ color: c.textDim, fontSize: 13, marginBottom: 8 }}>
                Quét thẻ QR của bảo vệ rồi chụp ảnh kèm (bắt buộc).
              </Text>
              <PhotoCapture uri={photo} onChange={setPhoto} label="Chụp ảnh kèm" />
            </>
          ) : (
            <>
              <Banner tone="warn">
                Chọn tay bị gắn cờ và giới hạn {MANUAL_LIMIT_PER_MONTH} lượt/tháng. Đã dùng {manualUsed}.
              </Banner>
              <Field
                label="Lý do"
                value={reason}
                onChangeText={setReason}
                placeholder="vd. Thẻ QR hỏng, mất điện thoại"
                multiline
              />
            </>
          )}
          <Btn label="Xác nhận chấm VÀO" style={{ marginTop: 16 }} onPress={() => submit('in')} />
        </>
      )}
    </Screen>
  );
}
