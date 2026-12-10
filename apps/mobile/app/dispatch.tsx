import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { RELATION_LABEL, classifyGuard } from '../src/lib/rules';
import { searchGuards } from '../src/lib/search';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import { OFFICER } from '../src/data/mock';
import { Avatar, Banner, Btn, Chip, Field, Glass, Hud, Screen } from '../src/ui/kit';

/** Điều động đột xuất: người thuộc cán bộ/chi nhánh khác hoặc ngoài danh sách → lệnh nháp chờ xác nhận. */
export default function Dispatch() {
  const p = useLocalSearchParams<{ guardId?: string; siteId?: string; postId?: string; alertId?: string }>();
  const router = useRouter();
  const { sites, guards, guardById, createDispatch, searchPeople, user, mockMode, reassignAlert } =
    useStore();
  const [guardId, setGuardId] = useState<string | null>(p.guardId ?? null);
  const [freeName, setFreeName] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [siteId, setSiteId] = useState<string | null>(p.siteId ?? sites[0]?.id ?? null);
  const [postId, setPostId] = useState<string | null>(p.postId ?? null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ draft: boolean; name: string } | null>(null);

  const guard = guardId ? guardById(guardId) : undefined;
  const site = sites.find((s) => s.id === siteId);
  useEffect(() => {
    const h = setTimeout(() => void searchPeople(q), 350);
    return () => clearTimeout(h);
  }, [q, searchPeople]);
  const hits = useMemo(
    () => (q.trim().length >= 2 ? searchGuards(guards, { q }).slice(0, 5) : []),
    [q, guards],
  );
  const relation = classifyGuard(guard ?? null, user ?? OFFICER);

  if (result) {
    return (
      <Screen>
        <Glass tone={result.draft ? 'warn' : 'ok'} style={{ gap: 8, paddingVertical: 24 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{result.name}</Text>
          <Text style={{ color: result.draft ? c.warn : c.ok, fontFamily: font.mono }}>
            {result.draft ? 'ĐÃ TẠO LỆNH NHÁP · CHỜ XÁC NHẬN' : 'ĐÃ ĐIỀU ĐỘNG · CÓ HIỆU LỰC'}
          </Text>
          <Text style={{ color: c.textDim, fontSize: 13 }}>
            {result.draft
              ? 'Cấp quản lý của người này sẽ xác nhận. Khi được xác nhận, người này hiện trong danh sách ca để chấm.'
              : 'Người này đã vào danh sách ca của mục tiêu.'}
          </Text>
        </Glass>
        <Btn
          label="Xem lệnh điều động"
          style={{ marginTop: 16 }}
          onPress={() => router.replace('/dispatches')}
        />
        <Btn label="Xong" variant="ghost" style={{ marginTop: 8 }} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Hud style={{ marginBottom: 8 }}>1 · Người được điều động</Hud>
      {guard ? (
        <Glass style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 8 }}>
          <Avatar name={guard.name} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '600' }}>{guard.name}</Text>
            <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>
              {guard.code} · {guard.branch} · QL: {guard.manager}
            </Text>
          </View>
          <Chip label="ĐỔI" tone="idle" onPress={() => setGuardId(null)} />
        </Glass>
      ) : (
        <>
          <Field
            label="Tìm theo tên, mã, SĐT"
            value={q}
            onChangeText={setQ}
            placeholder="Gõ ít nhất 2 ký tự (không dấu cũng được)"
          />
          {hits.map((g) => (
            <Glass
              key={g.id}
              onPress={() => {
                setGuardId(g.id);
                setQ('');
              }}
              style={{ marginBottom: 6 }}
            >
              <Text style={{ color: c.text, fontWeight: '600' }}>{g.name}</Text>
              <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>
                {g.code} · {g.branch} · {g.level}
              </Text>
            </Glass>
          ))}
          {mockMode ? (
            <Field
              label="Hoặc nhập tên nếu chưa có trong hệ thống"
              value={freeName}
              onChangeText={setFreeName}
              placeholder="Họ tên + SĐT"
            />
          ) : null}
        </>
      )}
      <View style={{ flexDirection: 'row', marginBottom: 14 }}>
        <Chip label={RELATION_LABEL[relation]} tone={relation === 'same-manager' ? 'ok' : 'warn'} />
      </View>

      <Hud style={{ marginBottom: 8 }}>2 · Mục tiêu nhận</Hud>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        {sites.map((s) => (
          <Chip
            key={s.id}
            label={s.name}
            tone="accent"
            active={s.id === siteId}
            onPress={() => {
              setSiteId(s.id);
              setPostId(null);
            }}
          />
        ))}
      </View>
      {site ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {site.posts.map((po) => (
            <Chip
              key={po.id}
              label={po.name}
              tone="ok"
              active={po.id === postId}
              onPress={() => setPostId(po.id)}
            />
          ))}
        </View>
      ) : null}

      <Field
        label="3 · Lý do"
        value={reason}
        onChangeText={setReason}
        placeholder="vd. Bãi xe thiếu người do nghỉ đột xuất"
        multiline
      />
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <Btn
        label="Tạo lệnh điều động"
        disabled={busy}
        onPress={async () => {
          if (busy) return;
          setBusy(true);
          setError('');
          const r = await createDispatch({
            guardId,
            guardName: guard?.name ?? freeName,
            toSiteId: siteId,
            postId,
            reason,
          });
          if (r.ok && p.alertId) {
            // Lệnh đã tạo; gắn vào cảnh báo để đóng cảnh báo kèm liên kết.
            const link = await reassignAlert(p.alertId, r.dispatch.id);
            if (!link.ok) setError(`Đã tạo lệnh nhưng chưa đóng được cảnh báo: ${link.error}`);
          }
          setBusy(false);
          if (r.ok) setResult({ draft: r.dispatch.status === 'draft', name: r.dispatch.guardName });
          else setError(r.error);
        }}
      />
    </Screen>
  );
}
