export interface ShiftNeed {
  date: string; // YYYY-MM-DD
  postId: string;
  shiftId: string;
  /** Số người còn thiếu sau khi trừ ca đã xếp. */
  missing: number;
}
export interface Candidate {
  id: string;
  rule: 'any' | 'prefer' | 'only';
  preferredShiftId: string | null;
  /** Vị trí gác đang biên chế (nếu có) để ưu tiên đúng vị trí. */
  postId: string | null;
  /** Ngày nhân viên thuộc biên chế mục tiêu. */
  available: (date: string) => boolean;
}
export interface DraftEntry {
  workDate: string;
  postId: string;
  shiftTemplateId: string;
  employeeId: string;
}
export interface Shortage {
  date: string;
  postId: string;
  shiftId: string;
  missing: number;
}

const dayMs = 86400_000;
const shift = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * dayMs).toISOString().slice(0, 10);

/**
 * Tự xếp ca theo định biên. Quy tắc, theo thứ tự:
 * 1. Nhân viên `only` chỉ nhận đúng ca của mình; `prefer` được cộng điểm lớn khi trúng ca ưu tiên.
 * 2. Mỗi người tối đa 1 ca/ngày, không quá `maxConsecutive` ngày liên tiếp (tính cả ca đã xếp trước đó).
 * 3. Cùng điều kiện thì chọn người ít ca nhất trong tháng (chia đều), ưu tiên giữ ca hôm qua và đúng vị trí biên chế.
 * Kết quả xác định (không ngẫu nhiên): hòa điểm thì theo mã id.
 */
export function autofill(p: {
  needs: ShiftNeed[];
  candidates: Candidate[];
  /** employeeId -> các ngày đã có ca (ở bất kỳ mục tiêu nào), gồm cả vài ngày trước đầu tháng. */
  worked: Map<string, Set<string>>;
  /** employeeId -> ca đã xếp ngày hôm trước (để giữ ca ổn định). */
  lastShift?: Map<string, string>;
  maxConsecutive?: number;
}): { entries: DraftEntry[]; shortages: Shortage[] } {
  const maxRun = p.maxConsecutive ?? 6;
  const worked = new Map([...p.worked].map(([k, v]) => [k, new Set(v)]));
  const total = new Map<string, number>();
  const prevShift = new Map(p.lastShift ?? []);
  const lastDay = new Map<string, string>(); // employee -> ngày gần nhất được xếp trong lần chạy này
  const entries: DraftEntry[] = [];
  const shortages: Shortage[] = [];
  const dates = [...new Set(p.needs.map((n) => n.date))].sort();
  const cands = [...p.candidates].sort((a, b) => a.id.localeCompare(b.id));

  const run = (id: string, date: string): number => {
    const w = worked.get(id);
    if (!w) return 0;
    let n = 0;
    for (let d = shift(date, -1); w.has(d); d = shift(d, -1)) n++;
    return n;
  };
  const eligible = (c: Candidate, date: string, shiftId: string) =>
    c.available(date) &&
    !worked.get(c.id)?.has(date) &&
    run(c.id, date) < maxRun &&
    (c.rule !== 'only' || c.preferredShiftId === shiftId);
  const score = (c: Candidate, date: string, shiftId: string, postId: string) => {
    let s = -(total.get(c.id) ?? 0) * 2;
    if (c.rule !== 'any' && c.preferredShiftId === shiftId) s += 1000;
    if (prevShift.get(c.id) === shiftId && lastDay.get(c.id) === shift(date, -1)) s += 30;
    if (c.postId === postId) s += 20;
    return s;
  };

  for (const date of dates) {
    const slots: { postId: string; shiftId: string }[] = [];
    for (const n of p.needs.filter((x) => x.date === date))
      for (let i = 0; i < n.missing; i++) slots.push({ postId: n.postId, shiftId: n.shiftId });
    // Ô ít người đủ điều kiện nhất xếp trước để không bị người khác lấy mất.
    const pending = [...slots];
    while (pending.length) {
      let bi = 0;
      let bc = Infinity;
      pending.forEach((s, i) => {
        const n = cands.filter((c) => eligible(c, date, s.shiftId)).length;
        if (n < bc) {
          bc = n;
          bi = i;
        }
      });
      const slot = pending.splice(bi, 1)[0] as { postId: string; shiftId: string };
      let best: Candidate | undefined;
      let bestScore = -Infinity;
      for (const c of cands) {
        if (!eligible(c, date, slot.shiftId)) continue;
        const sc = score(c, date, slot.shiftId, slot.postId);
        if (sc > bestScore) {
          best = c;
          bestScore = sc;
        }
      }
      if (!best) {
        const ex = shortages.find(
          (x) => x.date === date && x.postId === slot.postId && x.shiftId === slot.shiftId,
        );
        if (ex) ex.missing++;
        else shortages.push({ date, postId: slot.postId, shiftId: slot.shiftId, missing: 1 });
        continue;
      }
      entries.push({
        workDate: date,
        postId: slot.postId,
        shiftTemplateId: slot.shiftId,
        employeeId: best.id,
      });
      if (!worked.has(best.id)) worked.set(best.id, new Set());
      worked.get(best.id)?.add(date);
      total.set(best.id, (total.get(best.id) ?? 0) + 1);
      prevShift.set(best.id, slot.shiftId);
      lastDay.set(best.id, date);
    }
  }
  return { entries, shortages };
}
