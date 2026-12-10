import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { RELATION_LABEL } from '../src/lib/rules';
import { fmtTime } from '../src/lib/time';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import { Banner, Btn, Chip, Glass, Screen } from '../src/ui/kit';

const STATUS = {
  draft: ['NHÁP · CHỜ XÁC NHẬN', 'warn'],
  confirmed: ['ĐÃ XÁC NHẬN', 'ok'],
  rejected: ['BỊ TỪ CHỐI/HỦY', 'bad'],
} as const;

export default function Dispatches() {
  const { dispatches, siteById, confirmDispatch, cancelDispatch, reloadDispatches, mockMode } = useStore();
  const [error, setError] = useState('');
  useEffect(() => {
    void reloadDispatches();
  }, [reloadDispatches]);
  const act = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    const r = await fn();
    setError(r.ok ? '' : (r.error ?? 'Không thực hiện được.'));
  };
  return (
    <Screen>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {dispatches.length === 0 ? <Banner tone="warn">Chưa có lệnh điều động nào hôm nay.</Banner> : null}
      {dispatches.map((d) => {
        const [label, tone] = STATUS[d.status];
        const site = siteById(d.toSiteId);
        const post = site?.posts.find((p) => p.id === d.postId);
        return (
          <Glass
            key={d.id}
            tone={d.status === 'draft' ? 'warn' : undefined}
            style={{ marginBottom: 10, gap: 6 }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{d.guardName}</Text>
              <Chip label={label} tone={tone} />
            </View>
            <Text style={{ color: c.textDim, fontSize: 12 }}>
              Từ: {d.fromLabel} ({RELATION_LABEL[d.relation]})
            </Text>
            <Text style={{ color: c.textDim, fontSize: 12 }}>
              Đến: {site?.name}
              {post ? ` · ${post.name}` : ''}
            </Text>
            <Text style={{ color: c.textMute, fontSize: 12 }}>
              Lý do: {d.reason} · {fmtTime(d.createdAt)}
            </Text>
            {d.status === 'draft' ? (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                {mockMode || d.canConfirm ? (
                  <Btn
                    style={{ flex: 1 }}
                    label={mockMode ? 'Giả lập: xác nhận' : 'Xác nhận'}
                    onPress={() => act(() => confirmDispatch(d.id))}
                  />
                ) : null}
                <Btn
                  style={{ flex: 1 }}
                  variant="danger"
                  label="Hủy"
                  onPress={() => act(() => cancelDispatch(d.id))}
                />
              </View>
            ) : null}
          </Glass>
        );
      })}
      <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 10, marginTop: 4 }}>
        Bản thật: cấp quản lý bên cho mượn xác nhận trên app/web, không phải người tạo lệnh.
      </Text>
    </Screen>
  );
}
