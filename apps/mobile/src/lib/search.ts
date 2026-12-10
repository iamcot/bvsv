import { COMMAND_LEVELS, type CommandLevel, type Guard, type Region } from '../types';
import { matches } from './text';

export type GuardFilter = {
  q: string;
  /** Chỉ lấy các cấp từ mức này trở lên. */
  minLevel?: CommandLevel;
  region?: Region;
  branch?: string;
};

export function levelRank(l: CommandLevel): number {
  return COMMAND_LEVELS.indexOf(l);
}

/** Tìm nhân sự theo tên/mã/SĐT (không dấu), cấp chỉ huy và khu vực. */
export function searchGuards(guards: Guard[], f: GuardFilter): Guard[] {
  return guards
    .filter((g) => {
      if (f.region && g.region !== f.region) return false;
      if (f.branch && g.branch !== f.branch) return false;
      if (f.minLevel && levelRank(g.level) < levelRank(f.minLevel)) return false;
      return matches(`${g.name} ${g.code} ${g.phone}`, f.q);
    })
    .sort((a, b) => levelRank(b.level) - levelRank(a.level) || a.name.localeCompare(b.name, 'vi'));
}
