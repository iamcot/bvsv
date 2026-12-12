'use client';

import { useEffect } from 'react';

const INTERACTIVE =
  'nav,aside,header,.ant-layout-sider,.ant-menu,.ant-dropdown,.ant-tabs-nav,a,button,input,select,textarea,label,summary,[role="button"],[role="switch"],[contenteditable="true"],.ant-select,.ant-picker,.ant-switch,.ant-checkbox-wrapper,.ant-pagination,.ant-table-column-sorters';

/** Phần tử cha gần nhất đang cuộn ngang được (bảng antd, bảng thô trong khung overflow-x). */
function scroller(from: Element | null): HTMLElement | null {
  for (let el = from as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth + 1) continue;
    const ox = getComputedStyle(el).overflowX;
    if (ox === 'auto' || ox === 'scroll') return el;
  }
  return null;
}

/**
 * Giữ chuột và kéo ngang để cuộn mọi bảng/khung có thanh cuộn ngang (ủy quyền sự kiện toàn trang).
 * Không bắt đầu kéo khi nhấn vào nút, ô nhập, liên kết…; kéo xa hơn vài px thì bỏ qua cú nhấp để không mở nhầm dòng.
 */
export function DragScroll() {
  useEffect(() => {
    let box: HTMLElement | null = null;
    let startX = 0;
    let startLeft = 0;
    let moved = false;

    const down = (e: MouseEvent) => {
      if (e.button !== 0 || (e.target as Element).closest(INTERACTIVE)) return;
      box = scroller(e.target as Element);
      if (!box) return;
      startX = e.clientX;
      startLeft = box.scrollLeft;
      moved = false;
    };
    const move = (e: MouseEvent) => {
      if (!box) return;
      if (e.buttons === 0) return up(); // nhả chuột ngoài cửa sổ: dừng kéo
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < 5) return;
      if (!moved) {
        moved = true;
        document.body.style.userSelect = 'none';
        box.style.cursor = 'grabbing';
      }
      box.scrollLeft = startLeft - dx;
    };
    function up() {
      if (box) box.style.cursor = '';
      box = null;
      document.body.style.userSelect = '';
      if (moved) {
        const swallow = (ev: Event) => ev.stopPropagation();
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);
      }
      moved = false;
    }
    document.addEventListener('mousedown', down);
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
  }, []);
  return null;
}
