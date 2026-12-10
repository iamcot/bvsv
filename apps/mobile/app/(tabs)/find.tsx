import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { RELATION_SHORT, classifyGuard } from '../../src/lib/rules';
import { searchGuards } from '../../src/lib/search';
import { OFFICER } from '../../src/data/mock';
import { useStore } from '../../src/store';
import { c, font } from '../../src/theme';
import { COMMAND_LEVELS, type CommandLevel, type Region } from '../../src/types';
import { Avatar, Chip, Field, Glass, Hud, Screen } from '../../src/ui/kit';

const REGIONS: Region[] = ['Miền Bắc', 'Miền Trung', 'Miền Nam'];

/** Tìm nhân sự theo cấp chỉ huy và khu vực (F-… yêu cầu khách D15). */
export default function Find() {
  const router = useRouter();
  const { guards, siteById, searchPeople, user } = useStore();
  const [q, setQ] = useState('');
  const [level, setLevel] = useState<CommandLevel | undefined>();
  const [region, setRegion] = useState<Region | undefined>();
  useEffect(() => {
    const h = setTimeout(() => void searchPeople(q), 350);
    return () => clearTimeout(h);
  }, [q, searchPeople]);
  const results = useMemo(
    () => searchGuards(guards, { q, minLevel: level, region }),
    [guards, q, level, region],
  );

  return (
    <Screen>
      <Hud style={{ marginBottom: 8 }}>Tìm nhân sự</Hud>
      <Field
        label="Tên, mã nhân viên, SĐT"
        value={q}
        onChangeText={setQ}
        placeholder="Không dấu cũng được: nguyen van"
      />
      <Hud style={{ marginBottom: 6 }}>Từ cấp</Hud>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {COMMAND_LEVELS.slice(1).map((l) => (
          <Chip
            key={l}
            label={l}
            tone="accent"
            active={level === l}
            onPress={() => setLevel(level === l ? undefined : l)}
          />
        ))}
      </View>
      <Hud style={{ marginBottom: 6 }}>Khu vực</Hud>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {REGIONS.map((r) => (
          <Chip
            key={r}
            label={r}
            tone="accent"
            active={region === r}
            onPress={() => setRegion(region === r ? undefined : r)}
          />
        ))}
      </View>
      <Hud style={{ marginBottom: 8 }}>{results.length} kết quả</Hud>
      {results.slice(0, 40).map((g) => {
        const rel = classifyGuard(g, user ?? OFFICER);
        const home = g.homeSiteId ? siteById(g.homeSiteId)?.name : undefined;
        return (
          <Glass
            key={g.id}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 }}
            onPress={() => router.push({ pathname: '/dispatch', params: { guardId: g.id } })}
          >
            <Avatar name={g.name} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{g.name}</Text>
              <Text style={{ color: c.textMute, fontFamily: font.mono, fontSize: 11 }}>
                {g.code} · {g.level}
              </Text>
              <Text style={{ color: c.textDim, fontSize: 12 }}>
                {g.branch} · {home ?? 'Chưa gán mục tiêu'}
              </Text>
            </View>
            <Chip label={RELATION_SHORT[rel]} tone={rel === 'same-manager' ? 'ok' : 'warn'} />
          </Glass>
        );
      })}
    </Screen>
  );
}
