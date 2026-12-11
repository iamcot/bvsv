import {
  createContext,
  useCallback,
  useRef,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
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
import { api, onMustChangePassword } from './api';
import {
  mapPerson,
  mapRoster,
  mapSites,
  vnDate,
  type ApiPerson,
  type ApiPost,
  type ApiRosterRow,
  type ApiSite,
  type Page,
} from './api/mappers';
import { ApiError, uuid4, type ApiUser } from './api/client';
import {
  mapAlert,
  mapDispatch,
  mapRequest,
  type ApiAlert,
  type ApiDispatch,
  type ApiRequest,
} from './api/mappers';
import type { CorrectionRequest } from './types';
import { mapBoard, type ApiBoard, type SiteFlags } from './api/attendance';
import { appStore } from './api/appStore';
import { currentFix } from './lib/location';
import { createOutbox, type QueuedPunch, type SendOutcome } from './lib/outbox';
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
  /** Server buộc đổi mật khẩu (lần đầu hoặc sau khi quản trị đặt lại): chỉ dùng được màn đổi mật khẩu. */
  mustChangePassword: boolean;
  /** 'pending' = tài khoản mới chưa có quyền nào, chờ quản lý cấp. */
  access: 'loading' | 'pending' | 'ok';
  recheckAccess: () => Promise<void>;
  register: (
    cccd: string,
    phone: string,
    password: string,
  ) => Promise<{ ok: true; username: string } | { ok: false; error: string }>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<Check>;
  now: number;
  online: boolean;
  setOnline: (v: boolean) => void;
  sites: Site[];
  guards: Guard[];
  roster: RosterEntry[];
  events: AttendanceEvent[];
  /** Trạng thái ca theo mục tiêu từ server (cho phép chấm vào/ra, đã khóa). Chỉ có khi dùng dữ liệu thật. */
  siteFlags: Record<string, SiteFlags>;
  /** Lượt chờ gửi bị server từ chối khi đồng bộ (đã bỏ khỏi hàng đợi). */
  syncErrors: { localId: string; message: string }[];
  refreshBoards: () => Promise<void>;
  dispatches: Dispatch[];
  alerts: Alert[];
  manualUsed: number;
  pendingCount: number;
  /** true khi mục tiêu/quân số đang là dữ liệu giả (API chưa có endpoint hoặc chưa cấu hình). */
  dataMocked: boolean;
  dataLoading: boolean;
  dataError: string;
  reloadData: () => Promise<void>;
  /** Tìm nhân sự trong phạm vi quyền ở server (gộp kết quả vào danh sách). Chế độ giả: không làm gì. */
  searchPeople: (q: string) => Promise<void>;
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
  }) => Promise<
    { ok: true; event: AttendanceEvent; queued?: boolean } | { ok: false; error: string; code?: string }
  >;
  requests: CorrectionRequest[];
  reloadRequests: () => Promise<void>;
  createRequest: (input: {
    guardId: string;
    workDate: string;
    rosterEntryId?: string;
    type: 'forgot_in' | 'forgot_out' | 'other';
    proposed: { inAt?: string; outAt?: string };
    reason: string;
  }) => Promise<Check>;
  cancelRequest: (id: string) => Promise<Check>;
  /** Lệnh điều động từ server (nếu có API); làm mới sau khi tạo/xác nhận/hủy. */
  reloadDispatches: () => Promise<void>;
  createDispatch: (input: {
    guardId: string | null;
    guardName: string;
    toSiteId: string | null;
    postId: string | null;
    reason: string;
  }) => Promise<{ ok: true; dispatch: Dispatch } | { ok: false; error: string }>;
  confirmDispatch: (id: string) => Promise<Check>;
  cancelDispatch: (id: string) => Promise<Check>;
  syncQueue: () => Promise<number>;
  ackAlert: (id: string) => Promise<Check>;
  resolveAlert: (id: string, resolution: string) => Promise<Check>;
  reloadAlerts: () => Promise<void>;
  /** Gắn lệnh điều động vừa tạo vào cảnh báo thủng vị trí (đóng cảnh báo kèm liên kết). */
  reassignAlert: (id: string, dispatchId: string) => Promise<Check>;
  /** Số thông báo chưa đọc (cảnh báo leo thang gửi tới bạn). */
  unreadNotifications: number;
  markNotificationsRead: () => Promise<void>;
};

const StoreCtx = createContext<Ctx | null>(null);
let uid = 100;

/** Người dùng từ API → hồ sơ cán bộ. Danh sách mục tiêu/chi nhánh còn lấy từ dữ liệu giả cho tới khi API có. */
function officerFrom(u: ApiUser): typeof OFFICER {
  return { ...OFFICER, id: u.id, name: u.fullName, branch: '', siteIds: [] };
}

function eventFromQueued(i: QueuedPunch): AttendanceEvent {
  const b = i.body as {
    siteId: string;
    employeeId: string;
    kind: 'in' | 'out';
    method: CheckMethod;
    note?: string;
  };
  return {
    id: i.localId,
    guardId: b.employeeId,
    siteId: b.siteId,
    postId: null,
    kind: b.kind,
    method: b.method,
    at: Date.parse(i.deviceAt),
    note: b.note,
    photo: i.photoUri,
    pending: true,
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Ctx['user']>(null);
  const [mustChange, setMustChange] = useState(false);
  const [permissions, setPermissions] = useState<string[] | null>(null);
  const [ready, setReady] = useState(!api);
  const [online, setOnlineState] = useState(true);
  const [sites, setSites] = useState<Site[]>(SITES.filter((s) => OFFICER.siteIds.includes(s.id)));
  const [guards, setGuards] = useState<Guard[]>(GUARDS);
  const [dataMocked, setDataMocked] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');
  // Dùng thử: mọi lượt chấm nằm ở `localEvents`. Dùng thật: bảng ca từ server (`boardEvents`) + lượt đang chờ gửi (`localEvents`).
  const [localEvents, setEvents] = useState<AttendanceEvent[]>(EVENTS);
  const [boardEvents, setBoardEvents] = useState<AttendanceEvent[]>([]);
  const [siteFlags, setSiteFlags] = useState<Record<string, SiteFlags>>({});
  const [syncErrors, setSyncErrors] = useState<{ localId: string; message: string }[]>([]);
  const baseRef = useRef<{ sites: Site[] } | null>(null);
  const outbox = useMemo(() => createOutbox(appStore), []);
  const [unreadNotifications, setUnread] = useState(0);
  const [requests, setRequests] = useState<CorrectionRequest[]>([]);
  const [dispatches, setDispatches] = useState<Dispatch[]>(DISPATCHES);
  const [roster, setRoster] = useState<RosterEntry[]>(ROSTER);
  const [alerts, setAlerts] = useState<Alert[]>(ALERTS);
  const [manualUsed, setManualUsed] = useState(MANUAL_USED_THIS_MONTH);
  // Có API thì dùng giờ thật; dùng thử thì đồng hồ mô phỏng 10/12/2026 08:10.
  const clockBase = api ? Date.now() : CLOCK_BASE;
  const sitesRef = useRef<Site[]>([]);
  const [now, setNow] = useState(clockBase);
  const events = useMemo(
    () => (dataMocked ? localEvents : [...boardEvents, ...localEvents.filter((e) => e.pending)]),
    [dataMocked, localEvents, boardEvents],
  );

  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setNow(clockBase + (Date.now() - t0)), 15_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    sitesRef.current = sites;
  }, [sites]);

  useEffect(() => {
    onMustChangePassword(setMustChange);
    return () => onMustChangePassword(null);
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

  const siteById = useCallback((id: string) => sites.find((s) => s.id === id), [sites]);
  const guardById = useCallback((id: string) => guards.find((g) => g.id === id), [guards]);

  /**
   * Bảng ca từ server cho từng mục tiêu (định biên, ai đã vào/ra, có được chấm không).
   * Mục tiêu nào không có quyền/endpoint bảng ca thì lùi về lịch ca hôm nay (`/roster`).
   */
  const applyBoards = useCallback(async (client: NonNullable<typeof api>, base: Site[], today: string) => {
    const boards = await Promise.all(
      base.map(async (s) => {
        try {
          return await client.get<ApiBoard>(`/attendance/sites/${s.id}/board`);
        } catch (e) {
          if (e instanceof ApiError && [0, 403, 404, 405, 501].includes(e.status)) return null;
          throw e;
        }
      }),
    );
    const outSites: Site[] = [];
    const outRoster: RosterEntry[] = [];
    const people = new Map<string, Guard>();
    const evs: AttendanceEvent[] = [];
    const flags: Record<string, SiteFlags> = {};
    let fallbackRows: ApiRosterRow[] | null = null;
    for (const [i, s] of base.entries()) {
      const b = boards[i];
      if (b) {
        const m = mapBoard(b, s);
        outSites.push(m.site);
        outRoster.push(...m.roster);
        for (const g of m.people) people.set(g.id, g);
        evs.push(...m.events);
        flags[s.id] = m.flags;
      } else {
        fallbackRows ??= (
          await client.withFallback<ApiRosterRow[]>(`/roster?from=${today}&to=${today}`, () => [])
        ).data;
        const m = mapRoster(
          fallbackRows.filter((r) => r.siteId === s.id),
          [s],
        );
        outSites.push(s);
        outRoster.push(...m.roster);
        for (const g of m.people) people.set(g.id, g);
      }
    }
    setSites(outSites);
    setRoster(outRoster);
    setGuards((cur) => {
      const merged = new Map(cur.filter((g) => !GUARDS.some((x) => x.id === g.id)).map((g) => [g.id, g]));
      for (const g of people.values()) merged.set(g.id, { ...merged.get(g.id), ...g });
      return [...merged.values()];
    });
    setBoardEvents(evs);
    setSiteFlags(flags);
    setDataMocked(false);
  }, []);

  const refreshBoards = useCallback(async () => {
    const client = api;
    const base = baseRef.current;
    if (!client || !base) return;
    try {
      await applyBoards(
        client,
        base.sites.map((s) => sitesRef.current.find((x) => x.id === s.id) ?? s),
        vnDate(Date.now()),
      );
    } catch {
      /* giữ bảng cũ, lần làm mới sau sẽ thử lại */
    }
  }, [applyBoards]);

  /** Nạp mục tiêu, vị trí, lịch ca hôm nay từ API; endpoint nào chưa có thì dùng dữ liệu giả. */
  const reloadData = useCallback(async () => {
    const client = api;
    if (!client) return;
    setDataLoading(true);
    setDataError('');
    try {
      const today = vnDate(Date.now());
      const siteRes = await client.withFallback<Page<ApiSite>>('/sites?pageSize=100&isActive=true', () => ({
        items: [],
        total: 0,
        page: 1,
        pageSize: 100,
      }));
      if (siteRes.mocked) {
        setSites(SITES.filter((s) => OFFICER.siteIds.includes(s.id)));
        setGuards(GUARDS);
        setRoster(ROSTER);
        setEvents(EVENTS);
        setAlerts(ALERTS);
        setDataMocked(true);
        return;
      }
      const apiSites = siteRes.data.items;
      const postsBySite = new Map<string, ApiPost[]>();
      await Promise.all(
        apiSites.map(async (s) => {
          const r = await client.withFallback<ApiPost[]>(`/sites/${s.id}/posts`, () => []);
          postsBySite.set(s.id, r.data);
        }),
      );
      const mapped = mapSites(apiSites, postsBySite, []);
      baseRef.current = { sites: mapped };
      await applyBoards(client, mapped, today);
      setDispatches([]);
      setRequests([]);
      setAlerts([]);
      setManualUsed(0);
      void restoreQueued();
      void reloadDispatches();
      void reloadRequests();
      void reloadAlerts();
      setDataMocked(false);
    } catch (e) {
      setDataError(e instanceof ApiError ? e.message : 'Không tải được dữ liệu.');
    } finally {
      setDataLoading(false);
    }
  }, []);

  const searchPeople = useCallback(async (q: string) => {
    if (!api || q.trim().length < 2) return;
    try {
      const res = await api.withFallback<{ items: ApiPerson[] }>(
        `/people?pageSize=50&q=${encodeURIComponent(q.trim())}`,
        () => ({ items: [] }),
      );
      if (res.mocked) return;
      const mine = new Set(sitesRef.current.map((s) => s.name));
      const found = res.data.items.map((p) => mapPerson(p, mine));
      setGuards((cur) => {
        const known = new Map(cur.map((g) => [g.id, g]));
        for (const g of found)
          known.set(g.id, { ...known.get(g.id), ...g, homeSiteId: known.get(g.id)?.homeSiteId ?? null });
        return [...known.values()];
      });
    } catch {
      /* tìm lỗi thì giữ danh sách hiện có */
    }
  }, []);

  const reloadDispatches = useCallback(async () => {
    const client = api;
    if (!client) return;
    try {
      const res = await client.get<{ items: ApiDispatch[] }>('/dispatches?pageSize=50');
      setDispatches(res.items.map((d) => mapDispatch(d)));
    } catch {
      /* chưa có quyền/endpoint: giữ danh sách hiện có */
    }
  }, []);

  const reloadAlerts = useCallback(async () => {
    const client = api;
    if (!client) return;
    try {
      const res = await client.get<{ items: ApiAlert[] }>('/alerts?active=true&pageSize=100');
      const list = res.items.map((a) => mapAlert(a, sitesRef.current)).filter((a): a is Alert => !!a);
      setAlerts((cur) =>
        [...list, ...cur.filter((x) => x.status === 'resolved' && !list.some((y) => y.id === x.id))].slice(
          0,
          100,
        ),
      );
      const n = await client.get<{ id: string }[]>('/notifications?unread=true');
      setUnread(n.length);
    } catch {
      /* không có quyền alerts.read hoặc mất mạng: giữ danh sách hiện có */
    }
  }, []);

  const markNotificationsRead = useCallback(async () => {
    const client = api;
    if (!client) return;
    try {
      const n = await client.get<{ id: string }[]>('/notifications?unread=true');
      await Promise.all(n.map((x) => client.post(`/notifications/${x.id}/read`)));
      setUnread(0);
    } catch {
      /* thử lại lần sau */
    }
  }, []);

  const reloadRequests = useCallback(async () => {
    const client = api;
    if (!client) return;
    try {
      const res = await client.get<{ items: ApiRequest[] }>('/requests?view=mine&pageSize=50');
      setRequests(res.items.map((r) => mapRequest(r)));
    } catch {
      /* chưa có quyền/endpoint: giữ danh sách hiện có */
    }
  }, []);

  /** Hàng đợi offline còn lại từ phiên trước → hiện lại là lượt chờ gửi. */
  const restoreQueued = useCallback(async () => {
    const items = await outbox.load();
    if (!items.length) return;
    setEvents((cur) => {
      const have = new Set(cur.map((e) => e.id));
      return [...cur, ...items.filter((i) => !have.has(i.localId)).map((i) => eventFromQueued(i))];
    });
  }, [outbox]);

  const uploadPhoto = useCallback(async (uri: string): Promise<string> => {
    const client = api;
    if (!client) throw new ApiError(0, 'Không có kết nối.');
    const blob = await (await fetch(uri)).blob();
    const res = await client.postRaw<{ photoKey: string }>(
      '/uploads/attendance-photo',
      blob,
      blob.type === 'image/png' ? 'image/png' : 'image/jpeg',
    );
    return res.photoKey;
  }, []);

  /** Gửi một mục trong hàng đợi: tải ảnh (nếu có) rồi ghi lượt với idempotencyKey cũ. */
  const sendQueued = useCallback(
    async (item: QueuedPunch): Promise<SendOutcome> => {
      const client = api;
      if (!client) return { ok: false, retry: true };
      try {
        const body = {
          ...item.body,
          idempotencyKey: item.key,
          offline: true,
          deviceAt: item.deviceAt,
        } as Record<string, unknown>;
        if (item.photoUri && !body.photoKey) body.photoKey = await uploadPhoto(item.photoUri);
        await client.post('/attendance/events', body);
        return { ok: true };
      } catch (e) {
        if (
          e instanceof ApiError &&
          e.status >= 400 &&
          e.status < 500 &&
          e.status !== 401 &&
          e.status !== 408 &&
          e.status !== 429
        )
          return { ok: false, retry: false, message: e.message, code: e.code };
        return { ok: false, retry: true };
      }
    },
    [uploadPhoto],
  );

  const syncQueueRef = useRef<() => Promise<number>>(async () => 0);
  const syncQueue: Ctx['syncQueue'] = async () => {
    if (!api) {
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
    }
    const res = await outbox.flush(sendQueued);
    if (res.sent.length || res.rejected.length) {
      const done = new Set([...res.sent, ...res.rejected.map((x) => x.localId)]);
      setEvents((cur) => cur.filter((e) => !done.has(e.id)));
      if (res.rejected.length)
        setSyncErrors((cur) => [
          ...cur,
          ...res.rejected.map((x) => ({ localId: x.localId, message: x.message })),
        ]);
      await refreshBoards();
    }
    if (res.remaining === 0) setOnlineState(true);
    return res.sent.length;
  };
  syncQueueRef.current = syncQueue;

  const userId = user?.id;

  // Dùng dữ liệu thật: làm mới bảng ca mỗi 45 giây, thử gửi hàng đợi offline mỗi 30 giây.
  useEffect(() => {
    if (!userId || !api || dataMocked) return;
    const a = setInterval(() => {
      void refreshBoards();
      void reloadAlerts();
    }, 45_000);
    const b = setInterval(() => {
      void outbox.count().then((n) => n > 0 && void syncQueueRef.current());
    }, 30_000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [userId, dataMocked, refreshBoards, reloadAlerts, outbox]);

  const recheckAccess = useCallback(async () => {
    const client = api;
    if (!client) return;
    try {
      setPermissions((await client.me()).permissions);
    } catch {
      // Không xác định được quyền (mất mạng…): cho vào, server vẫn kiểm từng API.
      setPermissions((cur) => cur ?? ['unknown']);
    }
  }, []);
  useEffect(() => {
    if (user && api) void recheckAccess();
  }, [user?.id, recheckAccess]);
  const access: Ctx['access'] = !api
    ? 'ok'
    : permissions === null
      ? 'loading'
      : permissions.length === 0
        ? 'pending'
        : 'ok';

  useEffect(() => {
    if (userId && api && !mustChange && access === 'ok') void reloadData();
  }, [userId, mustChange, access, reloadData]);

  const register: Ctx['register'] = async (cccd, phone, password) => {
    if (!api) return { ok: false, error: 'Chưa cấu hình máy chủ nên chưa đăng ký được.' };
    try {
      const r = await api.register(cccd, phone, password);
      return { ok: true, username: r.username };
    } catch (e) {
      if (e instanceof ApiError && e.status === 429)
        return { ok: false, error: 'Thử quá nhiều lần. Hãy đợi một lúc rồi thử lại.' };
      if (e instanceof ApiError && e.status === 0) return { ok: false, error: e.message };
      return {
        ok: false,
        error: 'Không đăng ký được. Kiểm tra lại số CCCD, số điện thoại hoặc liên hệ quản lý của bạn.',
      };
    }
  };

  const changePassword: Ctx['changePassword'] = async (oldPassword, newPassword) => {
    if (!api) return { ok: true };
    try {
      await api.changePassword(oldPassword, newPassword);
      return { ok: true };
    } catch (e) {
      if (e instanceof ApiError && e.status === 401)
        return { ok: false, error: 'Mật khẩu hiện tại không đúng.' };
      return { ok: false, error: e instanceof ApiError ? e.message : 'Không đổi được mật khẩu, thử lại.' };
    }
  };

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

  /** Chấm bằng API thật: GPS + ảnh + ghi lượt (idempotent); mất mạng thì vào hàng đợi. */
  const punchReal = async (input: Parameters<Ctx['checkIn']>[0]): ReturnType<Ctx['checkIn']> => {
    const client = api;
    const site = siteById(input.siteId);
    const entry = roster.find((r) => r.siteId === input.siteId && r.guardId === input.guardId);
    if (!client || !site) return { ok: false, error: 'Không tìm thấy mục tiêu.' };
    const kind = input.kind ?? 'in';
    const method = input.method === 'face' || input.method === 'unknown' ? 'qr' : input.method;
    if (method === 'manual') {
      const c = checkManual(input.reason ?? '', 0);
      if (!c.ok) return c;
    }
    if (method === 'qr' && kind === 'in' && !input.photo)
      return { ok: false, error: 'Chấm QR bắt buộc chụp ảnh kèm.' };
    if (method === 'remote') {
      const c = checkRemote(site, input.note ?? '', !!input.photo);
      if (!c.ok) return c;
    }
    if (input.photo === 'simulated')
      return { ok: false, error: 'Dùng ảnh thật khi chấm với máy chủ (cấp quyền camera).' };

    const body: Record<string, unknown> = {
      method,
      kind,
      siteId: input.siteId,
      employeeId: input.guardId,
      ...(entry?.rosterEntryId ? { rosterEntryId: entry.rosterEntryId } : {}),
      ...(method === 'manual' ? { note: input.reason?.trim() } : {}),
      ...(method === 'remote' ? { note: input.note?.trim(), callAt: new Date().toISOString() } : {}),
    };
    if (method !== 'remote') {
      const fix = await currentFix();
      if (fix)
        Object.assign(body, {
          lat: fix.lat,
          lng: fix.lng,
          gpsAccuracyM: fix.accuracyM ?? undefined,
          mockLocation: fix.mocked,
        });
    }
    const key = uuid4();
    const localId = `l${++uid}`;
    const local: AttendanceEvent = {
      id: localId,
      guardId: input.guardId,
      siteId: input.siteId,
      postId: input.postId,
      kind,
      method,
      at: Date.now(),
      reason: input.reason,
      note: input.note,
      photo: input.photo,
      pending: true,
      flagged: method !== 'qr',
    };
    const queue = async () => {
      await outbox.add({
        key,
        localId,
        body,
        photoUri: input.photo,
        deviceAt: new Date().toISOString(),
        queuedAt: Date.now(),
      });
      setEvents((e) => [...e, local]);
      return { ok: true as const, event: local, queued: true };
    };
    if (!online) return queue();
    try {
      if (input.photo) body.photoKey = await uploadPhoto(input.photo);
      const res = await client.post<{ id: string; at: string }>('/attendance/events', {
        ...body,
        idempotencyKey: key,
      });
      void refreshBoards();
      return { ok: true, event: { ...local, id: res.id, at: Date.parse(res.at), pending: false } };
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) {
        setOnlineState(false);
        return queue();
      }
      return {
        ok: false,
        error: e instanceof ApiError ? e.message : 'Không chấm được, thử lại.',
        code: e instanceof ApiError ? e.code : undefined,
      };
    }
  };

  const checkIn: Ctx['checkIn'] = async (input) => {
    if (api && !dataMocked) return punchReal(input);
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

  const createDispatchMock: Ctx['createDispatch'] = async (input) => {
    const c = checkDispatch(input);
    if (!c.ok) return c;
    const guard = input.guardId ? (guardById(input.guardId) ?? null) : null;
    const relation = classifyGuard(guard, user ?? OFFICER);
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

  const confirmDispatchMock = async (id: string): Promise<Check> => {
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
    return { ok: true };
  };
  const cancelDispatchMock = async (id: string): Promise<Check> => {
    setDispatches((list) => list.map((d) => (d.id === id ? { ...d, status: 'rejected' } : d)));
    return { ok: true };
  };

  const createRequest: Ctx['createRequest'] = async (input) => {
    const client = api;
    if (!client || dataMocked) {
      const g = guardById(input.guardId);
      setRequests((cur) => [
        {
          id: `q${++uid}`,
          code: `GT-${String(cur.length + 1).padStart(4, '0')}`,
          guardId: input.guardId,
          guardName: g?.name ?? 'Nhân viên',
          workDate: input.workDate,
          type: input.type,
          reason: input.reason.trim(),
          status: 'pending',
          awaitingRole: 'hr_branch',
          createdAt: now,
          proposed: input.proposed,
        },
        ...cur,
      ]);
      return { ok: true };
    }
    try {
      await client.post('/requests', {
        employeeId: input.guardId,
        workDate: input.workDate,
        ...(input.rosterEntryId ? { rosterEntryId: input.rosterEntryId } : {}),
        type: input.type,
        proposed: input.proposed,
        reason: input.reason.trim(),
      });
      await reloadRequests();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof ApiError ? e.message : 'Không gửi được đơn, thử lại.' };
    }
  };

  const cancelRequest: Ctx['cancelRequest'] = async (id) => {
    const client = api;
    if (!client || dataMocked) {
      setRequests((cur) => cur.map((r) => (r.id === id ? { ...r, status: 'cancelled' } : r)));
      return { ok: true };
    }
    try {
      await client.post(`/requests/${id}/cancel`);
      await reloadRequests();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof ApiError ? e.message : 'Không hủy được đơn.' };
    }
  };

  const alertCall = async (id: string, path: string, body: unknown, mock: () => void): Promise<Check> => {
    const client = api;
    if (!client || dataMocked) {
      mock();
      return { ok: true };
    }
    try {
      await client.post(`/alerts/${id}/${path}`, body);
      await reloadAlerts();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof ApiError ? e.message : 'Không thực hiện được, thử lại.' };
    }
  };
  const ackAlert: Ctx['ackAlert'] = (id) =>
    alertCall(id, 'ack', undefined, () =>
      setAlerts((a) => a.map((x) => (x.id === id ? { ...x, status: 'acknowledged' } : x))),
    );
  const resolveAlert: Ctx['resolveAlert'] = (id, resolution) =>
    alertCall(id, 'close', { reason: resolution }, () =>
      setAlerts((a) => a.map((x) => (x.id === id ? { ...x, status: 'resolved', resolution } : x))),
    );
  const reassignAlert: Ctx['reassignAlert'] = (id, dispatchId) =>
    alertCall(id, 'reassign', { dispatchId }, () =>
      setAlerts((a) =>
        a.map((x) => (x.id === id ? { ...x, status: 'resolved', resolution: 'Đã điều người thay' } : x)),
      ),
    );

  const dispatchError = (e: unknown): Check => ({
    ok: false,
    error: e instanceof ApiError ? e.message : 'Không thực hiện được, thử lại.',
  });

  const createDispatch: Ctx['createDispatch'] = async (input) => {
    const client = api;
    if (!client || dataMocked) return createDispatchMock(input);
    const c = checkDispatch(input);
    if (!c.ok) return c;
    if (!input.guardId)
      return { ok: false, error: 'Chọn người trong hệ thống bằng ô tìm kiếm (tìm theo tên, mã hoặc SĐT).' };
    const flags = siteFlags[input.toSiteId as string];
    if (!flags?.shiftId) return { ok: false, error: 'Mục tiêu nhận chưa có ca đang mở để điều người vào.' };
    const realPost = input.postId && !input.postId.includes(':') ? input.postId : undefined;
    try {
      const d = await client.post<ApiDispatch>('/dispatches', {
        employeeId: input.guardId,
        toSiteId: input.toSiteId,
        workDate: vnDate(Date.now()),
        shiftTemplateId: flags.shiftId,
        ...(realPost ? { postId: realPost } : {}),
        reason: input.reason.trim(),
      });
      const dispatch = mapDispatch(d, input.postId, guardById(input.guardId)?.name ?? input.guardName);
      await Promise.all([reloadDispatches(), refreshBoards()]);
      return { ok: true, dispatch };
    } catch (e) {
      return dispatchError(e) as { ok: false; error: string };
    }
  };

  const confirmDispatch: Ctx['confirmDispatch'] = async (id) => {
    const client = api;
    if (!client || dataMocked) return confirmDispatchMock(id);
    try {
      await client.post(`/dispatches/${id}/confirm`);
      await Promise.all([reloadDispatches(), refreshBoards()]);
      return { ok: true };
    } catch (e) {
      return dispatchError(e);
    }
  };

  const cancelDispatch: Ctx['cancelDispatch'] = async (id) => {
    const client = api;
    if (!client || dataMocked) return cancelDispatchMock(id);
    try {
      await client.post(`/dispatches/${id}/cancel`);
      await Promise.all([reloadDispatches(), refreshBoards()]);
      return { ok: true };
    } catch (e) {
      return dispatchError(e);
    }
  };

  const value: Ctx = useMemo(
    () => ({
      user,
      mockMode: !api,
      ready,
      mustChangePassword: mustChange,
      access,
      recheckAccess,
      register,
      changePassword,
      login,
      logout: async () => {
        await api?.logout();
        setMustChange(false);
        setPermissions(null);
        setUser(null);
      },
      now,
      online,
      setOnline: setOnlineState,
      sites,
      guards,
      siteFlags,
      syncErrors,
      refreshBoards,
      dataMocked,
      dataLoading,
      dataError,
      reloadData,
      searchPeople,
      roster,
      events,
      dispatches,
      alerts,
      manualUsed,
      pendingCount: events.filter((e) => e.pending).length,
      siteById,
      guardById,
      checkIn,
      requests,
      reloadRequests,
      createRequest,
      cancelRequest,
      reloadDispatches,
      createDispatch,
      confirmDispatch,
      cancelDispatch,
      syncQueue,
      ackAlert,
      resolveAlert,
      reloadAlerts,
      reassignAlert,
      unreadNotifications,
      markNotificationsRead,
    }),
    [
      user,
      ready,
      mustChange,
      access,
      siteFlags,
      syncErrors,
      requests,
      sites,
      guards,
      dataMocked,
      dataLoading,
      dataError,
      now,
      online,
      roster,
      events,
      dispatches,
      alerts,
      manualUsed,
    ],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const v = useContext(StoreCtx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}
