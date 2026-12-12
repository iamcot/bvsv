'use client';

import { Check, ChevronDown, Search } from 'lucide-react';
import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { matches } from '../lib/text';

type Opt = { value: string; label: string; disabled: boolean };
/** Giống sự kiện change của <select> đủ dùng cho `e.target.value`. */
export type SelectChange = { target: { value: string; name?: string }; currentTarget: { value: string } };

function text(n: ReactNode): string {
  if (n === null || n === undefined || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(text).join('');
  if (isValidElement(n)) return text((n.props as { children?: ReactNode }).children);
  return '';
}

/** Đọc các <option> con (kể cả trong mảng/Fragment) thành danh sách lựa chọn. */
function readOptions(children: ReactNode, out: Opt[] = []): Opt[] {
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>;
    if (el.type === Fragment || el.type === 'optgroup') return void readOptions(el.props.children, out);
    if (el.type !== 'option') return;
    const label = text(el.props.children);
    out.push({
      value: el.props.value === undefined ? label : String(el.props.value),
      label,
      disabled: Boolean(el.props.disabled),
    });
  });
  return out;
}

/**
 * Ô chọn có tìm kiếm (không dấu), thay cho <select>: viết y như <select> với các <option> con,
 * `onChange={(e) => set(e.target.value)}`. Vẫn kiểm tra `required` của form như ô nhập thường.
 */
export function Select({
  value: rawValue,
  onChange,
  children,
  className = 'input',
  required,
  disabled,
  name,
  id,
  title,
  'aria-label': ariaLabel,
}: {
  value: string | number;
  onChange?: (e: SelectChange) => void;
  children: ReactNode;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  name?: string;
  id?: string;
  title?: string;
  'aria-label'?: string;
}) {
  const value = String(rawValue);
  const options = useMemo(() => readOptions(children), [children]);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<CSSProperties>({});
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();

  const current = options.find((o) => o.value === value);
  const shown = useMemo(() => options.filter((o) => matches(o.label, q)), [options, q]);

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.max(r.width, 220);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const below = window.innerHeight - r.bottom;
    const up = below < 280 && r.top > below;
    setPos(
      up
        ? { left, width, bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(320, r.top - 12) }
        : { left, width, top: r.bottom + 4, maxHeight: Math.min(320, below - 12) },
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    setActive(
      Math.max(
        0,
        shown.findIndex((o) => o.value === value),
      ),
    );
    search.current?.focus();
    // chỉ chạy khi vừa mở
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || btn.current?.contains(t)) return;
      setOpen(false);
    };
    const reflow = (e: Event) => {
      if (panel.current?.contains(e.target as Node)) return;
      place();
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', reflow, true);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', reflow, true);
    };
  }, [open, place]);

  useEffect(() => {
    panel.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const pick = (o: Opt) => {
    if (o.disabled) return;
    setOpen(false);
    setQ('');
    btn.current?.focus();
    if (o.value !== value)
      onChange?.({ target: { value: o.value, name }, currentTarget: { value: o.value } });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = shown[active];
      if (o) pick(o);
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      setOpen(false);
      setQ('');
      if (e.key === 'Escape') btn.current?.focus();
    }
  };

  // Lề/độ rộng tự co nằm ở khung ngoài để bố cục giống <select> cũ.
  const cls = className.split(/\s+/).filter(Boolean);
  const outer = cls.filter((c) => /^!?-?m[trblxy]?-/.test(c));
  const inner = cls.filter((c) => !outer.includes(c)).join(' ');
  const autoWidth = cls.some((c) => /^!?w-(auto|\[)/.test(c));
  return (
    <span className={`relative inline-block align-middle ${autoWidth ? '' : 'w-full'} ${outer.join(' ')}`}>
      <button
        ref={btn}
        id={id}
        type="button"
        title={title}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        className={`${inner} inline-flex items-center gap-1.5 text-left disabled:opacity-60`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setOpen(true);
          } else if (!open && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
            setQ(e.key);
            setOpen(true);
          }
        }}
      >
        <span
          className={`min-w-0 flex-1 truncate ${current && current.value !== '' ? '' : 'text-black/25 dark:text-white/25'}`}
        >
          {current?.label || ' '}
        </span>
        <ChevronDown size={14} className="shrink-0 opacity-25" aria-hidden />
      </button>
      {/* Giữ kiểm tra `required` gốc của trình duyệt. */}
      <input
        tabIndex={-1}
        aria-hidden
        required={required}
        name={name}
        value={value}
        onChange={() => undefined}
        onInvalid={() => btn.current?.focus()}
        className="pointer-events-none absolute bottom-0 left-1/2 h-px w-px opacity-0"
      />
      {/* Portal ra <body>: khung cha có backdrop-filter/transform (.glass) làm `position: fixed` lệch và bị cắt. */}
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={panel}
              style={{
                position: 'fixed',
                zIndex: 1100,
                boxShadow:
                  '0 6px 16px 0 rgb(0 0 0 / 0.08), 0 3px 6px -4px rgb(0 0 0 / 0.12), 0 9px 28px 8px rgb(0 0 0 / 0.05)',
                ...pos,
              }}
              className="flex flex-col overflow-hidden rounded-lg bg-surface p-1 text-[14px] text-ink"
            >
              <label className="mb-1 flex items-center gap-2 rounded-md border border-[var(--c-line)] px-2.5 py-1">
                <Search size={14} className="shrink-0 text-muted" aria-hidden />
                <input
                  ref={search}
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onKey}
                  placeholder="Tìm…"
                  aria-label="Tìm trong danh sách"
                  aria-controls={listId}
                  className="min-w-0 flex-1 bg-transparent outline-none"
                />
              </label>
              <ul id={listId} role="listbox" className="min-h-0 flex-1 overflow-y-auto">
                {shown.length === 0 ? <li className="px-3 py-2 text-muted">Không có kết quả</li> : null}
                {shown.map((o, i) => (
                  <li
                    key={`${o.value}-${i}`}
                    data-i={i}
                    role="option"
                    aria-selected={o.value === value}
                    aria-disabled={o.disabled || undefined}
                    onPointerEnter={() => setActive(i)}
                    onClick={() => pick(o)}
                    className={`flex cursor-pointer items-center gap-2 rounded px-3 py-[5px] ${
                      o.value === value
                        ? 'bg-[var(--c-primary-bg)] font-semibold'
                        : i === active
                          ? 'bg-black/[0.04] dark:bg-white/[0.08]'
                          : ''
                    } ${o.disabled ? 'cursor-not-allowed opacity-50' : ''} ${o.value === '' ? 'text-muted' : ''}`}
                  >
                    <span className="min-w-0 flex-1">{o.label || ' '}</span>
                    {o.value === value ? (
                      <Check size={14} className="shrink-0 text-[#1677ff]" aria-hidden />
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
