import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ALERTS,
  CLOCK_BASE,
  DEMO_LOGIN,
  DISPATCHES,
  EVENTS,
  GUARDS,
  MANUAL_USED_THIS_MONTH,
  OFFICER,
  ROSTER,
  SITES,
} from './data/mock';
import { api } from './api';
import { ApiError, type ApiUser } from './api/client';
import { guardState } from './lib/roster';
import { checkDispatch, checkManual, checkRemote, checkWindow, classifyGuard, type Check } from './lib/rules';
import type {
  Alert,
  AttendanceEvent,
  CheckKind,
  CheckMethod,
  Dispatch,
  Guard,
  RosterEntry,
  Site,
} from './types';

/**
 * Kho trạng thái giả lập (chưa nối API). Mọi hàm ghi trả về Check/kết quả
 * để giao diện hiện đúng thông báo thành công/thất bại như khi có server.
 */
type Ctx = {
  user: typeof OFFICER | null;
  /** true khi đang dùng đăng nhập + dữ liệu giả (chưa cấu hình EXPO_PUBLIC_API_URL). */
  mockMode: boolean;
  /** false trong lúc khôi phục phiên đã lưu khi mở app. */
  ready: boolean;
  login: (username: string, password: string) => Promise<Check>;
  logout: () => Promise<void>;
  now: number;
  online: boolean;
  setOnline: (v: boolean) => void;
  sites: Site[];
  guards: Guard[];
  roster: RosterEntry[];
  events: AttendanceEvent[];
  dispatches: Dispatch[];
  alerts: Alert[];
  manualUsed: number;
  pendingCount: number;
  siteById: (id: string) => Site | undefined;
  guardById: (id: string) => Guard | undefined;
  checkIn: (input: {
    guardId: string;
    siteId: string;
    postId: string | null;
    method: CheckMethod;
    kind?: CheckKind;
    reason?: string;
    note?: string;
    photo?: string;
  }) => { ok: true; event: AttendanceEvent } | { ok: false; error: string };
  createDispatch: (input: {
    guardId: string | null;
    guardName: string;
    toSiteId: string | null;
    postId: string | null;
    reason: string;
  }) => { ok: true; dispatch: Dispatch } | { ok: false; error: string };
  confirmDispatch: (id: string) => void;
  cancelDispatch: (id: string) => void;
  syncQueue: () => number;
  ackAlert: (id: string) => void;
  resolveAlert: (id: string, resolution: string) => void;
};

const StoreCtx = createContext<Ctx | null>(null);
let uid = 100;

/** Người dùng từ API → hồ sơ cán bộ. Danh sách mục tiêu/chi nhánh còn lấy từ dữ liệu giả cho tới khi API có. */
function officerFrom(u: ApiUser): typeof OFFICER {
  return { ...OFFICER, id: u.id, name: u.fullName };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Ctx['user']>(null);
  const [ready, setReady] = useState(!api);
  const [online, setOnlineState] = useState(true);
  const [events, setEvents] = useState<AttendanceEvent[]>(EVENTS);
  const [dispatches, setDispatches] = useState<Dispatch[]>(DISPATCHES);
  const [roster, setRoster] = useState<RosterEntry[]>(ROSTER);
  const [alerts, setAlerts] = useState<Alert[]>(ALERTS);
  const [manualUsed, setManualUsed] = useState(MANUAL_USED_THIS_MONTH);
  const [now, setNow] = useState(CLOCK_BASE);

  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setNow(CLOCK_BASE + (Date.now() - t0)), 15_000);
    return () => clearInterval(id);
  }, []);

  // Mở app: khôi phục phiên từ refresh token đã lưu.
  useEffect(() => {
    if (!api) return;
    let alive = true;
    api
      .restore()
      .then((u) => alive && u && setUser(officerFrom(u)))
      .catch(() => undefined)
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  const siteById = useCallback((id: string) => SITES.find((s) => s.id === id), []);
  const guardById = useCallback((id: string) => GUARDS.find((g) => g.id === id), []);

  const login: Ctx['login'] = async (username, password) => {
    if (api) {
      try {
        setUser(officerFrom(await api.login(username.trim(), password)));
        return { ok: true };
      } catch (e) {
        if (e instanceof ApiError) {
          if (e.status === 401) return { ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' };
          if (e.status === 429)
            return {
              ok: false,
              error: `Tài khoản tạm khóa${e.retryAfterSec ? `, thử lại sau ${Math.ceil(e.retryAfterSec / 60)} phút` : ''}.`,
            };
          return { ok: false, error: e.message };
        }
        return { ok: false, error: 'Không đăng nhập được.' };
      }
    }
    if (username.trim() === DEMO_LOGIN.username && password === DEMO_LOGIN.password) {
      setUser(OFFICER);
      return { ok: true };
    }
    return { ok: false, error: 'Sai tên đăng nhập hoặc mật khẩu.' };
  };

  const checkIn: Ctx['checkIn'] = (input) => {
    const site = siteById(input.siteId);
    if (!site) return { ok: false, error: 'Không tìm thấy mục tiêu.' };
    const kind = input.kind ?? 'in';
    const win = checkWindow(site, now);
    if (!win.ok) return win;
    if (input.method === 'manual') {
      const c = checkManual(input.reason ?? '', manualUsed);
      if (!c.ok) return c;
    }
    if (input.method === 'qr' && kind === 'in' && !input.photo)
      return { ok: false, error: 'Chấm QR bắt buộc chụp ảnh kèm.' };
    if (input.method === 'remote') {
      const c = checkRemote(site, input.note ?? '', !!input.photo);
      if (!c.ok) return c;
    }
    const st = guardState(site, input.guardId, events, now).state;
    if (kind === 'in' && (st === 'in' || st === 'late'))
      return { ok: false, error: 'Người này đã chấm vào ca.' };
    if (kind === 'out' && st !== 'in' && st !== 'late')
      return { ok: false, error: 'Chưa chấm vào nên chưa thể chấm ra.' };
    const event: AttendanceEvent = {
      id: `e${++uid}`,
      guardId: input.guardId,
      siteId: input.siteId,
      postId: input.postId,
      kind,
      method: input.method,
      at: now,
      reason: input.reason,
      note: input.note,
      photo: input.photo,
      pending: !online,
      flagged: input.method === 'manual' || input.method === 'remote',
    };
    setEvents((e) => [...e, event]);
    if (input.method === 'manual') setManualUsed((n) => n + 1);
    return { ok: true, event };
  };

  const createDispatch: Ctx['createDispatch'] = (input) => {
    const c = checkDispatch(input);
    if (!c.ok) return c;
    const guard = input.guardId ? (guardById(input.guardId) ?? null) : null;
    const relation = classifyGuard(guard, OFFICER);
    const from = guard
      ? `${guard.homeSiteId ? (siteById(guard.homeSiteId)?.name ?? 'Mục tiêu khác') : 'Dự phòng'} · ${guard.branch}`
      : 'Ngoài danh sách';
    const dispatch: Dispatch = {
      id: `d${++uid}`,
      guardId: input.guardId,
      guardName: guard?.name ?? input.guardName.trim(),
      toSiteId: input.toSiteId as string,
      postId: input.postId,
      fromLabel: from,
      relation,
      reason: input.reason.trim(),
      createdAt: now,
      // Người cùng cán bộ quản lý: điều động có hiệu lực ngay; còn lại là lệnh nháp chờ xác nhận.
      status: relation === 'same-manager' ? 'confirmed' : 'draft',
    };
    setDispatches((d) => [dispatch, ...d]);
    if (dispatch.status === 'confirmed' && guard && dispatch.postId) {
      setRoster((r) => [
        ...r,
        {
          guardId: guard.id,
          siteId: dispatch.toSiteId,
          postId: dispatch.postId as string,
          dispatchId: dispatch.id,
        },
      ]);
    }
    return { ok: true, dispatch };
  };

  const confirmDispatch = (id: string) => {
    setDispatches((list) =>
      list.map((d) => {
        if (d.id !== id) return d;
        if (d.guardId && d.postId) {
          setRoster((r) => [
            ...r,
            {
              guardId: d.guardId as string,
              siteId: d.toSiteId,
              postId: d.postId as string,
              dispatchId: d.id,
            },
          ]);
        }
        return { ...d, status: 'confirmed' };
      }),
    );
  };
  const cancelDispatch = (id: string) =>
    setDispatches((list) => list.map((d) => (d.id === id ? { ...d, status: 'rejected' } : d)));

  const syncQueue = () => {
    let n = 0;
    setEvents((list) =>
      list.map((e) => {
        if (e.pending) {
          n++;
          return { ...e, pending: false };
        }
        return e;
      }),
    );
    return n;
  };

  const value: Ctx = useMemo(
    () => ({
      user,
      mockMode: !api,
      ready,
      login,
      logout: async () => {
        await api?.logout();
        setUser(null);
      },
      now,
      online,
      setOnline: setOnlineState,
      sites: SITES.filter((s) => OFFICER.siteIds.includes(s.id)),
      guards: GUARDS,
      roster,
      events,
      dispatches,
      alerts,
      manualUsed,
      pendingCount: events.filter((e) => e.pending).length,
      siteById,
      guardById,
      checkIn,
      createDispatch,
      confirmDispatch,
      cancelDispatch,
      syncQueue,
      ackAlert: (id) => setAlerts((a) => a.map((x) => (x.id === id ? { ...x, status: 'acknowledged' } : x))),
      resolveAlert: (id, resolution) =>
        setAlerts((a) => a.map((x) => (x.id === id ? { ...x, status: 'resolved', resolution } : x))),
    }),
    [user, ready, now, online, roster, events, dispatches, alerts, manualUsed],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const v = useContext(StoreCtx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}
