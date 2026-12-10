import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { CheckCircle2 } from 'lucide-react-native';
import { guardState } from '../src/lib/roster';
import { fmtMin, fmtTime } from '../src/lib/time';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import { Avatar, Banner, Btn, Chip, Field, Glass, Hud, Screen } from '../src/ui/kit';
import { PhotoCapture } from '../src/ui/PhotoCapture';

/** Chấm hộ từ xa cho chốt lẻ: gọi điện xác nhận, bảo vệ gửi ảnh nhận ca. */
export default function Remote() {
  const p = useLocalSearchParams<{ siteId?: string }>();
  const router = useRouter();
  const { sites, roster, events, now, guardById, checkIn } = useStore();
  const isolated = sites.filter((s) => s.isolated);
  const [siteId, setSiteId] = useState(p.siteId ?? isolated[0]?.id ?? '');
  const site = sites.find((s) => s.id === siteId);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState<string | null>(null);

  const entry = site ? roster.find((r) => r.siteId === site.id) : undefined;
  const guard = entry ? guardById(entry.guardId) : undefined;
  const st = site && guard ? guardState(site, guard.id, events, now) : null;

  if (done) {
    return (
      <Screen>
        <Glass tone="ok" style={{ alignItems: 'center', gap: 8, paddingVertical: 28 }}>
          <CheckCircle2 size={52} color={c.ok} />
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{guard?.name}</Text>
          <Text style={{ color: c.ok, fontFamily: font.mono }}>ĐÃ CHẤM HỘ · {done}</Text>
          <Text style={{ color: c.textDim, fontSize: 12 }}>Gắn cờ để hậu kiểm ngẫu nhiên</Text>
        </Glass>
        <Btn label="Xong" style={{ marginTop: 16 }} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Hud style={{ marginBottom: 8 }}>Chốt lẻ của tôi</Hud>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {sites.map((s) => (
          <Chip
            key={s.id}
            label={s.name}
            tone={s.isolated ? 'accent' : 'idle'}
            active={s.id === siteId}
            onPress={() => {
              setSiteId(s.id);
              setError('');
            }}
          />
        ))}
      </View>
      {site && !site.isolated ? (
        <Banner tone="bad">Mục tiêu này không phải chốt lẻ nên không được chấm hộ từ xa.</Banner>
      ) : null}
      {site && guard ? (
        <Glass style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 14 }}>
          <Avatar name={guard.name} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>{guard.name}</Text>
            <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>
              {guard.phone} · ca {fmtMin(site.shiftStartMin)}–{fmtMin(site.shiftEndMin)}
            </Text>
          </View>
          {st && (st.state === 'in' || st.state === 'late') ? (
            <Chip label={`VÀO ${fmtTime(st.inAt ?? 0)}`} tone="ok" />
          ) : null}
        </Glass>
      ) : null}
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <Field
        label="Ghi chú cuộc gọi xác nhận"
        value={note}
        onChangeText={setNote}
        placeholder="vd. 08:05 gọi, bảo vệ đã có mặt tại chốt"
        multiline
      />
      <Hud style={{ marginBottom: 6 }}>Ảnh nhận ca (bảo vệ gửi)</Hud>
      <PhotoCapture uri={photo} onChange={setPhoto} label="Đính ảnh nhận ca" />
      <Btn
        style={{ marginTop: 16 }}
        label="Xác nhận chấm hộ"
        disabled={!site?.isolated || !guard}
        onPress={async () => {
          if (!site || !guard || !entry) return;
          const r = await checkIn({
            guardId: guard.id,
            siteId: site.id,
            postId: entry.postId,
            method: 'remote',
            note,
            photo: photo ?? undefined,
          });
          if (r.ok) setDone(fmtTime(r.event.at));
          else setError(r.error);
        }}
      />
    </Screen>
  );
}
