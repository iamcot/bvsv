'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Có giá trị này thì cột sắp xếp được. */
  sort?: (row: T) => string | number;
  className?: string;
};

type Props<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  pageSize?: number;
  /** Bật cột chọn nhiều; trả về các khóa đang chọn. */
  selectable?: boolean;
  onSelectionChange?: (keys: string[]) => void;
  onRowClick?: (row: T) => void;
  activeKey?: string;
  empty?: string;
};

/** Bảng dùng chung (P1-05): sắp xếp, phân trang, chọn nhiều. Lọc do trang gọi tự làm rồi truyền `rows`. */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  pageSize = 15,
  selectable,
  onSelectionChange,
  onRowClick,
  activeKey,
  empty = 'Không có kết quả phù hợp.',
}: Props<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!col?.sort || !sort) return rows;
    const f = col.sort;
    return [...rows].sort((a, b) => {
      const x = f(a);
      const y = f(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [rows, columns, sort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const cur = Math.min(page, pages);
  const view = sorted.slice((cur - 1) * pageSize, cur * pageSize);

  function update(next: Set<string>) {
    setPicked(next);
    onSelectionChange?.([...next]);
  }
  const allOnPage = view.length > 0 && view.every((r) => picked.has(rowKey(r)));

  return (
    <div>
      <div className="glass overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {selectable ? (
                <th className="th w-8">
                  <input
                    type="checkbox"
                    aria-label="Chọn cả trang"
                    className="accent-brand-600"
                    checked={allOnPage}
                    onChange={() => {
                      const next = new Set(picked);
                      view.forEach((r) => (allOnPage ? next.delete(rowKey(r)) : next.add(rowKey(r))));
                      update(next);
                    }}
                  />
                </th>
              ) : null}
              {columns.map((c) => (
                <th
                  key={c.key}
                  className="th"
                  aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                >
                  {c.sort ? (
                    <button
                      className="inline-flex items-center gap-1 uppercase"
                      onClick={() =>
                        setSort((s) =>
                          s?.key === c.key
                            ? s.dir === 1
                              ? { key: c.key, dir: -1 }
                              : null
                            : { key: c.key, dir: 1 },
                        )
                      }
                    >
                      {c.header}
                      {sort?.key === c.key ? (
                        sort.dir === 1 ? (
                          <ArrowUp size={11} />
                        ) : (
                          <ArrowDown size={11} />
                        )
                      ) : null}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r) => {
              const k = rowKey(r);
              return (
                <tr
                  key={k}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={`hover:bg-brand-500/5 ${onRowClick ? 'cursor-pointer' : ''} ${activeKey === k ? 'bg-brand-500/12' : ''}`}
                >
                  {selectable ? (
                    <td className="td" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label="Chọn dòng"
                        className="accent-brand-600"
                        checked={picked.has(k)}
                        onChange={() => {
                          const next = new Set(picked);
                          if (!next.delete(k)) next.add(k);
                          update(next);
                        }}
                      />
                    </td>
                  ) : null}
                  {columns.map((c) => (
                    <td key={c.key} className={`td ${c.className ?? ''}`}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              );
            })}
            {view.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="td py-8 text-center text-muted"
                >
                  {empty}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {sorted.length > pageSize || picked.size > 0 ? (
        <div className="mt-3 flex items-center justify-between text-[13px]">
          <span className="font-mono text-xs text-muted">
            Trang {cur}/{pages} · {sorted.length} dòng{picked.size ? ` · đã chọn ${picked.size}` : ''}
          </span>
          <div className="flex gap-2">
            <button className="btn" disabled={cur <= 1} onClick={() => setPage(cur - 1)}>
              Trước
            </button>
            <button className="btn" disabled={cur >= pages} onClick={() => setPage(cur + 1)}>
              Sau
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
