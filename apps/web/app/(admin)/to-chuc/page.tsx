'use client';

import { Building, ChevronDown, ChevronRight, MapPin, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { PageHeader, Pill } from '../../../components/ui';
import { ORG_TREE, orgStats, type OrgNode } from '../../../lib/mock';

const KIND_LABEL = { company: 'Công ty', region: 'Miền', branch: 'Chi nhánh' } as const;

function Node({ node, depth }: { node: OrgNode; depth: number }) {
  const [open, setOpen] = useState(node.kind !== 'branch');
  const stats = orgStats(node);
  const hasChildren = node.children.length > 0;
  return (
    <li>
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2 hover:bg-brand-500/10"
        style={{ paddingLeft: 8 + depth * 22 }}
      >
        <button
          aria-label={open ? 'Thu gọn' : 'Mở rộng'}
          disabled={!hasChildren}
          onClick={() => setOpen((o) => !o)}
          className="grid size-5 place-items-center disabled:opacity-0"
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        <Building size={15} className="text-brand-600" />
        <span className={node.kind === 'branch' ? 'font-medium' : 'font-bold'}>{node.name}</span>
        <Pill cls={node.kind === 'branch' ? 'p-idle' : 'p-gold'}>{node.code}</Pill>
        <span className="hud hidden sm:inline">{KIND_LABEL[node.kind]}</span>
        <span className="ml-auto flex gap-4 font-mono text-xs text-[#6b5d33]">
          <span className="flex items-center gap-1">
            <Users size={13} /> {stats.employees}
          </span>
          <span className="flex items-center gap-1">
            <MapPin size={13} /> {stats.sites}
          </span>
        </span>
      </div>
      {hasChildren && open ? (
        <ul>
          {node.children.map((c) => (
            <Node key={c.id} node={c} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export default function OrgPage() {
  return (
    <>
      <PageHeader
        title="Cây tổ chức"
        sub="Công ty → VP đại diện 3 miền → Chi nhánh. Cán bộ gắn trực tiếp vào chi nhánh (không có cấp Đội)."
        actions={
          <button className="btn btn-accent" disabled title="Có ở task P1-06">
            <Plus size={15} /> Thêm chi nhánh
          </button>
        }
      />
      <div className="glass p-2 sm:p-3">
        <div className="mb-1 flex gap-4 px-3 py-1 font-mono text-[10.5px] tracking-widest text-[#7a6a3c] uppercase">
          <span>Đơn vị</span>
          <span className="ml-auto flex gap-4">
            <span>Nhân sự</span>
            <span>Mục tiêu</span>
          </span>
        </div>
        <ul>
          <Node node={ORG_TREE} depth={0} />
        </ul>
      </div>
    </>
  );
}
