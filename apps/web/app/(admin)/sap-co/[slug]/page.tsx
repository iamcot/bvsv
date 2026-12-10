import { Hammer } from 'lucide-react';
import { PageHeader } from '../../../../components/ui';
import { SOON_TITLES } from '../../../../lib/nav';

export default async function SoonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <>
      <PageHeader title={SOON_TITLES[slug] ?? 'Chức năng'} />
      <div className="glass flex flex-col items-center gap-2 px-6 py-16 text-center">
        <Hammer className="text-brand-600" />
        <p className="font-semibold">Màn hình này đang được xây dựng.</p>
        <p className="text-[13px] text-[#6b5d33]">Xem lộ trình trong docs/09-ke-hoach-trien-khai.md.</p>
      </div>
    </>
  );
}
