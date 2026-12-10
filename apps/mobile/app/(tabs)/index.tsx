import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Camera, QrCode, Radio, UserPlus } from 'lucide-react-native';
import {
  groupByPost,
  guardState,
  shiftEndMs,
  shiftPhase,
  shiftStartMs,
  siteSummary,
  type GuardState,
} from '../../src/lib/roster';
import { fmtDate, fmtDuration, fmtMin, fmtTime, fmtWeekday } from '../../src/lib/time';
import { useStore } from '../../src/store';
import { c, font } from '../../src/theme';
import { Avatar, Banner, Btn, Chip, Glass, Hud, Kpi, Screen } from '../../src/ui/kit';

const STATE_UI: Record<GuardState, { label: string; tone: 'ok' | 'warn' | 'bad' | 'idle' }> = {
  in: { label: 'Đã vào', tone: 'ok' },
  late: { label: 'Vào muộn', tone: 'warn' },
  out: { label: 'Đã ra', tone: 'idle' },
  waiting: { label: 'Chưa tới ca', tone: 'idle' },
  absent: { label: 'Chưa vào', tone: 'bad' },
};

const METHOD_LABEL = { face: 'FACE', qr: 'QR', manual: 'TAY', remote: 'TỪ XA', unknown: '' } as const;

export default function CurrentShift() {
  const router = useRouter();
  const {
    sites,
    roster,
    events,
    now,
    online,
    pendingCount,
    guardById,
    dispatches,
    mockMode,
    dataMocked,
    dataLoading,
    dataError,
    reloadData,
  } = useStore();
  const [siteId, setSiteId] = useState(sites[0]?.id ?? '');
  const site = sites.find((x) => x.id === siteId) ?? sites[0];
  if (!site)
    return (
      <Screen>
        {dataLoading ? <ActivityIndicator color={c.accent} style={{ marginTop: 40 }} /> : null}
        {dataError ? <Banner tone="bad">{dataError}</Banner> : null}
        {!dataLoading && !dataError ? (
          <Banner tone="warn">
            Chưa có mục tiêu nào trong phạm vi của bạn. Liên hệ Hành chính để được gán quyền.
          </Banner>
        ) : null}
        <Btn variant="ghost" label="Tải lại" onPress={() => void reloadData()} />
      </Screen>
    );

  const sum = siteSummary(site, roster, events, now);
  const phase = shiftPhase(site, now);
  const start = shiftStartMs(site, now);
  const end = shiftEndMs(site, now);
  const countdown =
    phase === 'before'
      ? `bắt đầu sau ${fmtDuration(start - now)}`
      : phase === 'running'
        ? `còn ${fmtDuration(end - now)}`
        : 'đã kết thúc';
  const drafts = dispatches.filter((d) => d.status === 'draft').length;

  const footer = (
    <View
      style={{ padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.ink2 }}
    >
      <Btn
        label="QUÉT KHUÔN MẶT (sắp có)"
        variant="ghost"
        disabled
        icon={<Camera size={20} color={c.textDim} />}
        onPress={() => {}}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn
          style={{ flex: 1 }}
          label="Quét QR"
          icon={<QrCode size={20} color={c.ink} />}
          onPress={() => router.push({ pathname: '/scan', params: { siteId: site.id } })}
        />
        <Btn
          style={{ flex: 1 }}
          variant="ghost"
          label="Người ngoài DS"
          icon={<UserPlus size={20} color={c.text} />}
          onPress={() => router.push({ pathname: '/dispatch', params: { siteId: site.id } })}
        />
      </View>
      {site.isolated ? (
        <Btn
          variant="ghost"
          label="Chấm hộ từ xa (chốt lẻ)"
          icon={<Radio size={20} color={c.accent} />}
          onPress={() => router.push({ pathname: '/remote', params: { siteId: site.id } })}
        />
      ) : null}
    </View>
  );

  return (
    <Screen footer={footer}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Hud>★ Sao Vàng</Hud>
        <Chip label={online ? '● ONLINE' : '○ OFFLINE'} tone={online ? 'ok' : 'warn'} />
      </View>
      <Text style={{ color: c.textDim, marginTop: 4, fontSize: 12 }}>
        {fmtWeekday(now)} {fmtDate(now)} · {fmtTime(now)}
      </Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginVertical: 12 }}
        contentContainerStyle={{ gap: 8 }}
      >
        {sites.map((x) => (
          <Chip
            key={x.id}
            label={x.name}
            tone="accent"
            active={x.id === site.id}
            onPress={() => setSiteId(x.id)}
          />
        ))}
      </ScrollView>

      {dataError ? <Banner tone="bad">{dataError}</Banner> : null}
      {!mockMode && dataMocked ? (
        <Banner tone="warn">Máy chủ chưa có dữ liệu ca: đang hiện dữ liệu giả.</Banner>
      ) : null}
      {!online || pendingCount > 0 ? (
        <Pressable onPress={() => router.push('/queue')}>
          <Banner tone="warn">
            {online
              ? `${pendingCount} lượt chờ gửi · chạm để đồng bộ`
              : `Mất mạng: lượt chấm lưu trên máy (${pendingCount} chờ gửi).`}
          </Banner>
        </Pressable>
      ) : null}
      {drafts > 0 ? (
        <Pressable onPress={() => router.push('/dispatches')}>
          <Banner tone="warn">{drafts} lệnh điều động nháp đang chờ xác nhận · chạm để xem</Banner>
        </Pressable>
      ) : null}

      <Glass style={{ marginBottom: 12 }}>
        <Hud>Mục tiêu · {site.code}</Hud>
        <Text style={{ color: c.text, fontSize: 17, fontWeight: '700', marginTop: 2 }}>{site.name}</Text>
        <Text style={{ color: c.textDim, fontSize: 12, marginTop: 2 }}>{site.address}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <Chip label={`CA ${fmtMin(site.shiftStartMin)}–${fmtMin(site.shiftEndMin)}`} tone="accent" />
          <Chip label={countdown} tone={phase === 'running' ? 'ok' : 'idle'} />
          {site.isolated ? <Chip label="CHỐT LẺ" tone="warn" /> : null}
        </View>
      </Glass>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        <Kpi label="Định biên" value={sum.required} />
        <Kpi label="Đã vào" value={sum.present} tone="ok" />
        <Kpi label="Thiếu" value={sum.missing} tone={sum.missing > 0 ? 'bad' : 'ok'} />
      </View>

      {groupByPost(site, roster).map((grp) => {
        const have = grp.entries.filter((e) =>
          ['in', 'late'].includes(guardState(site, e.guardId, events, now).state),
        ).length;
        const gap = phase !== 'before' && have < grp.required;
        return (
          <View key={grp.postId} style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
              <Hud>{grp.name}</Hud>
              <Text style={{ fontFamily: font.mono, fontSize: 11, color: gap ? c.bad : c.textDim }}>
                {have}/{grp.required}
              </Text>
            </View>
            {grp.entries.map((e) => {
              const guard = guardById(e.guardId);
              if (!guard) return null;
              const st = guardState(site, e.guardId, events, now);
              const ui = STATE_UI[st.state];
              return (
                <Glass
                  key={e.guardId}
                  tone={st.state === 'absent' ? 'bad' : st.state === 'late' ? 'warn' : undefined}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    marginBottom: 6,
                    minHeight: 60,
                  }}
                  onPress={() =>
                    router.push({
                      pathname: '/checkin',
                      params: { guardId: e.guardId, siteId: site.id, postId: e.postId },
                    })
                  }
                >
                  <Avatar name={guard.name} tone={c[ui.tone]} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{guard.name}</Text>
                    <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>
                      {guard.code} · {guard.level}
                      {e.dispatchId ? ' · điều động' : ''}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Chip label={ui.label.toUpperCase()} tone={ui.tone} />
                    {st.event ? (
                      <Text style={{ color: c.textDim, fontFamily: font.mono, fontSize: 11 }}>
                        {fmtTime(st.event.at)} {METHOD_LABEL[st.event.method]}
                        {st.event.pending ? ' ⏳' : ''}
                        {st.event.flagged ? ' ⚑' : ''}
                      </Text>
                    ) : null}
                  </View>
                </Glass>
              );
            })}
            {grp.entries.length === 0 ? (
              <Glass tone={phase === 'before' ? undefined : 'bad'} style={{ gap: 8 }}>
                <Text style={{ color: c.textDim, fontSize: 13 }}>
                  Chưa có ai được xếp vào vị trí này hôm nay.
                </Text>
                <Btn
                  variant="ghost"
                  label="Điều người vào vị trí"
                  onPress={() =>
                    router.push({ pathname: '/dispatch', params: { siteId: site.id, postId: grp.postId } })
                  }
                />
              </Glass>
            ) : null}
          </View>
        );
      })}
    </Screen>
  );
}
