import type { PrismaClient } from '@bvsv/db';
import { fold } from './normalize.js';

/**
 * Ghép mục tiêu trùng: cùng một điểm (PGD, trụ sở, ATM) có một bản nhập từ Excel nhân viên (mã slug, có
 * phân công/định biên) và một bản chuyển từ DB hợp đồng cũ (mã MTxxx, có dòng hợp đồng). Giữ bản Excel (đã
 * có phân công, sự kiện chấm công, mã QR có thể đã in), chuyển mọi thứ của bản cũ sang rồi xóa bản cũ.
 * Bản cũ đã ghép được ghi vào settings `legacy.siteMerges` để lần nhập DB cũ sau không tạo lại.
 */

export interface MergeCandidate {
  id: string;
  code: string;
  name: string;
  address: string | null;
  /** Excel: tên nhóm chi nhánh (group_name). Cũ: tên chi nhánh khách (customer_branches.name). */
  group: string | null;
}

export interface SitePair {
  keep: MergeCandidate;
  drop: MergeCandidate;
  /** exact: tên điểm trùng sau chuẩn hóa; loose: trùng sau khi bỏ chữ phụ ("và ATM", ngoặc...). */
  how: 'exact' | 'loose' | 'manual';
}

export interface PairResult {
  pairs: SitePair[];
  /** Một bản có nhiều ứng viên ở phía kia: không ghép tự động. */
  ambiguous: { site: MergeCandidate; candidates: MergeCandidate[] }[];
  unmatchedKeep: MergeCandidate[];
  unmatchedDrop: MergeCandidate[];
}

export interface MergeOverrides {
  /** Cặp ghép tay: mã bản giữ → mã bản cũ (MTxxx). */
  pairs?: Record<string, string>;
  /** Mã (bản nào cũng được) không bao giờ ghép tự động. */
  exclude?: string[];
}

export const MERGES_KEY = 'legacy.siteMerges';

const words = (s: string) =>
  fold(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** "NGÂN HÀNG ... VIỆT NAM - CHI NHÁNH KCN BIÊN HÒA" / "VTB - Chi nhánh Ninh Thuận" → "kcn bien hoa". */
export function groupKey(s: string | null): string {
  let w = words(s ?? '');
  const i = w.lastIndexOf('chi nhanh ');
  if (i >= 0) w = w.slice(i + 'chi nhanh '.length);
  return w
    .replace(/^(vtb|ngan hang tnhh indovina tai)\s+/, '')
    .replace(/\btp\b/g, 'thanh pho')
    .replace(/\bhcm\b/g, 'ho chi minh')
    .trim();
}

/** Tên điểm chuẩn hóa: "Phòng giao dịch X" = "PGD X", "Trụ sở chi nhánh" = "TSCN". */
export function siteKey(s: string): string {
  return words(s)
    .replace(/\bphong giao dich\b/g, 'pgd')
    .replace(/\b(tru so chi nhanh|tru so cn|tru so)\b/g, 'tscn')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Bỏ thêm chữ phụ: "và atm", phần trong ngoặc, số thứ tự dính liền. */
export function looseKey(s: string): string {
  return siteKey(s.replace(/\([^)]*\)/g, ' '))
    .replace(/\bva atm\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tên điểm của bản Excel: bỏ đuôi " - <nhóm>". */
export function keepPlace(c: MergeCandidate): string {
  const g = (c.group ?? '').trim();
  const n = c.name.trim();
  if (g && n.toLowerCase().endsWith(` - ${g.toLowerCase()}`)) return n.slice(0, n.length - g.length - 3);
  // Nhóm kiểu "VTB - Chi nhánh X": tên đuôi là " - X".
  const m = / - ([^-]+)$/.exec(n);
  return m && groupKey(g) === groupKey(m[1] as string) ? n.slice(0, m.index) : n;
}

/** Tên điểm của bản cũ: tên lúc nhập là "<mục tiêu> - <nhãn chi nhánh>". */
export function dropPlace(c: MergeCandidate): string {
  const i = c.name.lastIndexOf(' - ');
  return i > 0 ? c.name.slice(0, i) : c.name;
}

function sameGroup(a: string, b: string): 'exact' | 'contains' | null {
  if (!a || !b) return null;
  if (a === b) return 'exact';
  const pad = (s: string) => ` ${s} `;
  return pad(b).includes(pad(a)) || pad(a).includes(pad(b)) ? 'contains' : null;
}

/** Ghép một-một. Bản giữ hoặc bản cũ có hơn một ứng viên thì để vào danh sách cần xem tay. */
export function pairSites(
  keep: MergeCandidate[],
  drop: MergeCandidate[],
  overrides: MergeOverrides = {},
): PairResult {
  const excluded = new Set(overrides.exclude ?? []);
  const pairs: SitePair[] = [];
  const usedKeep = new Set<string>();
  const usedDrop = new Set<string>();
  const byCode = (list: MergeCandidate[], code: string) => list.find((c) => c.code === code);
  for (const [k, d] of Object.entries(overrides.pairs ?? {})) {
    const a = byCode(keep, k);
    const b = byCode(drop, d);
    if (!a || !b) continue;
    pairs.push({ keep: a, drop: b, how: 'manual' });
    usedKeep.add(a.id);
    usedDrop.add(b.id);
  }

  const k2 = keep.filter((c) => !usedKeep.has(c.id) && !excluded.has(c.code) && c.group);
  const d2 = drop.filter((c) => !usedDrop.has(c.id) && !excluded.has(c.code));
  // Nhóm của bản giữ ứng với chi nhánh nào của bản cũ: khớp hẳn trước, chứa nhau chỉ khi duy nhất.
  const dropGroups = [...new Set(d2.map((d) => groupKey(d.group)))];
  const groupOf = new Map<string, string | null>();
  for (const g of new Set(k2.map((c) => groupKey(c.group)))) {
    const exact = dropGroups.filter((x) => sameGroup(g, x) === 'exact');
    const loose = dropGroups.filter((x) => sameGroup(g, x) === 'contains');
    groupOf.set(
      g,
      exact.length === 1 ? exact[0]! : exact.length === 0 && loose.length === 1 ? loose[0]! : null,
    );
  }

  const cand = new Map<string, { d: MergeCandidate; how: 'exact' | 'loose' }[]>();
  for (const k of k2) {
    const g = groupOf.get(groupKey(k.group));
    if (!g) continue;
    const inGroup = d2.filter((d) => groupKey(d.group) === g);
    const ks = siteKey(keepPlace(k));
    let hits: { d: MergeCandidate; how: 'exact' | 'loose' }[] = inGroup
      .filter((d) => siteKey(dropPlace(d)) === ks)
      .map((d) => ({ d, how: 'exact' as const }));
    if (!hits.length) {
      const kl = looseKey(keepPlace(k));
      hits = inGroup.filter((d) => looseKey(dropPlace(d)) === kl).map((d) => ({ d, how: 'loose' as const }));
    }
    if (hits.length) cand.set(k.id, hits);
  }
  // Số bản giữ nhắm vào cùng một bản cũ.
  // Một bản cũ bị nhiều bản giữ nhắm tới: chỉ ghép khi đúng một bản khớp hẳn tên (vd. "TSCN" thắng "TSCN (Áp tải)").
  const claims = new Map<string, { all: number; exact: number }>();
  for (const hits of cand.values())
    for (const h of hits) {
      const c = claims.get(h.d.id) ?? { all: 0, exact: 0 };
      c.all++;
      if (h.how === 'exact') c.exact++;
      claims.set(h.d.id, c);
    }

  const ambiguous: PairResult['ambiguous'] = [];
  for (const k of k2) {
    const hits = cand.get(k.id);
    if (!hits) continue;
    const only = hits[0]!;
    const c = claims.get(only.d.id)!;
    if (hits.length === 1 && (c.all === 1 || (only.how === 'exact' && c.exact === 1))) {
      pairs.push({ keep: k, drop: only.d, how: only.how });
      usedKeep.add(k.id);
      usedDrop.add(only.d.id);
    } else ambiguous.push({ site: k, candidates: hits.map((h) => h.d) });
  }
  return {
    pairs,
    ambiguous,
    unmatchedKeep: keep.filter((c) => !usedKeep.has(c.id) && !ambiguous.some((a) => a.site.id === c.id)),
    unmatchedDrop: drop.filter((c) => !usedDrop.has(c.id)),
  };
}

/** Đọc hai phía từ DB: bản cũ = mã MT…, bản giữ = còn lại (trừ mục tiêu đại diện khách "kh-…"). */
export async function loadCandidates(
  prisma: PrismaClient,
): Promise<{ keep: MergeCandidate[]; drop: MergeCandidate[] }> {
  const sites = await prisma.site.findMany({
    select: {
      id: true,
      code: true,
      name: true,
      address: true,
      groupName: true,
      customerBranch: { select: { name: true } },
    },
    orderBy: { code: 'asc' },
  });
  const keep: MergeCandidate[] = [];
  const drop: MergeCandidate[] = [];
  for (const s of sites) {
    const legacy = /^MT\d+$/.test(s.code);
    const c = {
      id: s.id,
      code: s.code,
      name: s.name,
      address: s.address,
      group: legacy ? (s.customerBranch?.name ?? null) : s.groupName,
    };
    if (legacy) drop.push(c);
    else if (!/^MT-KH\d+-CHUAGAN$/.test(s.code) && !s.code.startsWith('kh-')) keep.push(c);
  }
  return { keep, drop };
}

export interface MergeOutcome {
  merged: number;
  failed: { keep: string; drop: string; error: string }[];
  moved: Record<string, number>;
}

/** Bảng có cột trỏ tới sites/posts (đọc từ information_schema để không sót bảng mới). */
async function references(prisma: PrismaClient, table: 'sites' | 'posts') {
  return prisma.$queryRawUnsafe<{ t: string; c: string }[]>(
    `SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = ? ORDER BY TABLE_NAME`,
    table,
  );
}

const q = (s: string) => `\`${s.replace(/`/g, '')}\``;

/**
 * Ghép từng cặp trong một giao dịch: vị trí trùng tên gộp vào vị trí của bản giữ, các bảng khác đổi site_id;
 * bản giữ nhận chi nhánh khách/khách/địa chỉ của bản cũ khi còn trống hoặc khác (hợp đồng là lớp thương mại).
 * Dòng còn vướng khóa duy nhất: cảnh báo/phân quyền mục tiêu trùng thì bỏ bản cũ; biên bản nghiệm thu trùng thì hủy cặp.
 */
export async function mergeSites(prisma: PrismaClient, pairs: SitePair[]): Promise<MergeOutcome> {
  const siteRefs = (await references(prisma, 'sites')).filter((r) => r.t !== 'posts');
  const postRefs = await references(prisma, 'posts');
  const out: MergeOutcome = { merged: 0, failed: [], moved: {} };
  const bump = (k: string, n: number) => n && (out.moved[k] = (out.moved[k] ?? 0) + n);
  const merges =
    ((await prisma.setting.findUnique({ where: { key: MERGES_KEY } }))?.value as Record<
      string,
      string
    > | null) ?? {};

  for (const p of pairs) {
    try {
      await prisma.$transaction(
        async (tx) => {
          const [keep, drop] = await Promise.all([
            tx.site.findUniqueOrThrow({ where: { id: p.keep.id } }),
            tx.site.findUniqueOrThrow({ where: { id: p.drop.id } }),
          ]);
          // Vị trí: trùng tên (bỏ dấu) thì gộp, không thì chuyển cả vị trí sang bản giữ.
          const keepPosts = await tx.post.findMany({ where: { siteId: keep.id } });
          const dropPosts = await tx.post.findMany({ where: { siteId: drop.id } });
          for (const dp of dropPosts) {
            const same = keepPosts.find((kp) => fold(kp.name) === fold(dp.name));
            if (!same) {
              await tx.post.update({ where: { id: dp.id }, data: { siteId: keep.id } });
              bump('posts', 1);
              continue;
            }
            for (const r of postRefs) {
              const n = await tx.$executeRawUnsafe(
                `UPDATE IGNORE ${q(r.t)} SET ${q(r.c)} = ? WHERE ${q(r.c)} = ?`,
                same.id,
                dp.id,
              );
              bump(r.t, n);
            }
            await tx.$executeRawUnsafe('DELETE FROM `alerts` WHERE `post_id` = ?', dp.id);
            await tx.post.delete({ where: { id: dp.id } });
            bump('posts (gộp)', 1);
          }
          for (const r of siteRefs) {
            const n = await tx.$executeRawUnsafe(
              `UPDATE IGNORE ${q(r.t)} SET ${q(r.c)} = ? WHERE ${q(r.c)} = ?`,
              keep.id,
              drop.id,
            );
            bump(r.t, n);
          }
          // Cảnh báo là dữ liệu sinh lại được; phân quyền mục tiêu trùng người thì bỏ bản thừa.
          await tx.$executeRawUnsafe('DELETE FROM `alerts` WHERE `site_id` = ?', drop.id);
          await tx.$executeRawUnsafe(
            `DELETE a FROM user_sites a JOIN user_sites b ON a.user_id = b.user_id AND a.site_id = b.site_id
               AND a.from_date = b.from_date AND a.to_date <=> b.to_date AND a.id > b.id
             WHERE a.site_id = ?`,
            keep.id,
          );
          await tx.site.update({
            where: { id: keep.id },
            data: {
              customerId: drop.customerId,
              customerBranchId: drop.customerBranchId ?? keep.customerBranchId,
              address: keep.address ?? drop.address,
              lat: keep.lat ?? drop.lat,
              lng: keep.lng ?? drop.lng,
            },
          });
          await tx.site.delete({ where: { id: drop.id } }); // còn dòng nào trỏ tới thì lỗi FK, hủy cả cặp
        },
        { timeout: 60_000 },
      );
      merges[p.drop.code] = p.keep.code;
      out.merged++;
    } catch (e) {
      out.failed.push({
        keep: p.keep.code,
        drop: p.drop.code,
        error: e instanceof Error ? e.message.slice(0, 200) : String(e),
      });
    }
  }
  await prisma.setting.upsert({
    where: { key: MERGES_KEY },
    create: { key: MERGES_KEY, value: merges },
    update: { value: merges },
  });
  return out;
}
