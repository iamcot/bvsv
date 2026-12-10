import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { REQUEST_STATUS_LABEL, REQUEST_TYPE_LABEL } from '../src/lib/request';
import { fmtDate, fmtTime } from '../src/lib/time';
import { useStore } from '../src/store';
import { c, font } from '../src/theme';
import { Banner, Btn, Chip, Glass, Screen } from '../src/ui/kit';

const TONE = { pending: 'warn', approved: 'ok', rejected: 'bad', cancelled: 'idle' } as const;

export default function Requests() {
  const { requests, reloadRequests, cancelRequest } = useStore();
  const [error, setError] = useState('');
  useEffect(() => {
    void reloadRequests();
  }, [reloadRequests]);
  return (
    <Screen>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {requests.length === 0 ? <Banner tone="warn">Bạn chưa lập đơn giải trình nào.</Banner> : null}
      {requests.map((r) => (
        <Glass
          key={r.id}
          tone={r.status === 'pending' ? 'warn' : undefined}
          style={{ marginBottom: 10, gap: 6 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{r.guardName}</Text>
            <Chip label={(REQUEST_STATUS_LABEL[r.status] ?? r.status).toUpperCase()} tone={TONE[r.status]} />
          </View>
          <Text style={{ color: c.textDim, fontSize: 12 }}>
            {REQUEST_TYPE_LABEL[r.type] ?? r.type}
            {r.workDate ? ` · ngày công ${fmtDate(Date.parse(`${r.workDate}T00:00:00+07:00`))}` : ''}
          </Text>
          {r.proposed.inAt || r.proposed.outAt ? (
            <Text style={{ color: c.textDim, fontFamily: font.mono, fontSize: 11 }}>
              Đề xuất:{r.proposed.inAt ? ` vào ${fmtTime(Date.parse(r.proposed.inAt))}` : ''}
              {r.proposed.outAt ? ` ra ${fmtTime(Date.parse(r.proposed.outAt))}` : ''}
            </Text>
          ) : null}
          <Text style={{ color: c.textMute, fontSize: 12 }}>
            {r.code} · {r.reason}
          </Text>
          {r.status === 'pending' && r.awaitingRole ? (
            <Text style={{ color: c.warn, fontFamily: font.mono, fontSize: 11 }}>
              Đang chờ: {r.awaitingRole}
            </Text>
          ) : null}
          {r.status === 'pending' ? (
            <Btn
              variant="danger"
              label="Hủy đơn"
              onPress={async () => {
                const res = await cancelRequest(r.id);
                setError(res.ok ? '' : res.error);
              }}
            />
          ) : null}
        </Glass>
      ))}
    </Screen>
  );
}
