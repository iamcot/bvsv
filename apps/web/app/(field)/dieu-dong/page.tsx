'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Đã gom vào trang Thao tác; giữ đường dẫn cũ (kể cả tham số điền sẵn). */
export default function Moved() {
  const router = useRouter();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    q.set('tab', 'dieu-dong');
    router.replace(`/thao-tac?${q.toString()}`);
  }, [router]);
  return null;
}
