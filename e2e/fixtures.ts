// e2e/fixtures.ts — helper E2E chạy trên hustalo-server thật (cổng 5000, qua proxy Vite 5173).
// - newUser(): tài khoản mới duy nhất cho mỗi test.
// - registerViaApi(): POST /auth/register, trả user + refresh token (cookie Set-Cookie) để nạp vào context của trang
//   (client khôi phục phiên bằng POST /auth/refresh như khi tải lại trang).
// - openParty()/twoUsers(): mỗi người dùng một browser context riêng (micro/camera giả của Chromium).
// Server giới hạn 30 req/phút cho /auth và 300 req/10 phút cho /api/v1 trên mỗi IP: giữ số người dùng và số lần mở
// trang ở mức tối thiểu; registerViaApi tự chờ khi gần hết lượt /auth. Chạy lại cả bộ nhiều lần thì khởi động lại server
// (bộ đếm nằm trong RAM).
import {
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
  type WebSocket,
} from '@playwright/test';

const BASE_URL = new URL(process.env.E2E_BASE_URL ?? 'http://localhost:5173');

export interface E2eUser {
  email: string;
  username: string;
  displayName: string;
  password: string;
}

export interface RegisteredUser extends E2eUser {
  id: string;
  accessToken: string;
  refreshToken: string;
}

let seq = 0;
export function newUser(prefix = 'E2E'): E2eUser {
  seq += 1;
  const tag = `${Date.now().toString(36)}${seq}${Math.floor(Math.random() * 1e4).toString(36)}`;
  return {
    email: `e2e.${tag}@hustalo.test`,
    username: `e2e_${tag}`,
    displayName: `${prefix} ${tag}`,
    password: `Secret${tag}9`,
  };
}

interface AuthBody {
  data: { user: { id: string }; accessToken: string };
}

/** Lượt /auth (30/phút) cần chừa lại cho các lần mở trang (POST /auth/refresh) sau khi đăng ký. */
const AUTH_RESERVE = 10;

/**
 * Đăng ký qua REST. Server trả `RateLimit-Remaining`/`RateLimit-Reset` (giây): gần hết lượt hoặc đã bị 429 thì chờ cửa
 * sổ mới, để cả bộ test chạy liền một mạch.
 */
export async function registerViaApi(request: APIRequestContext, user: E2eUser): Promise<RegisteredUser> {
  const post = () =>
    request.post('/api/v1/auth/register', {
      data: { email: user.email, username: user.username, displayName: user.displayName, password: user.password },
    });
  const waitReset = async (headers: Record<string, string>) => {
    const seconds = Number(headers['ratelimit-reset'] ?? 60);
    await new Promise((r) => setTimeout(r, (seconds + 1) * 1000));
  };
  let res = await post();
  if (res.status() === 429) {
    await waitReset(res.headers());
    res = await post();
  }
  expect(res.status(), `POST /auth/register → ${res.status()}`).toBe(201);
  const body = (await res.json()) as AuthBody;
  if (Number(res.headers()['ratelimit-remaining'] ?? AUTH_RESERVE) < AUTH_RESERVE) await waitReset(res.headers());
  const refreshToken = /(?:^|\n)hustalo_rt=([^;]+)/.exec(res.headers()['set-cookie'] ?? '')?.[1];
  if (!refreshToken) throw new Error('POST /auth/register không đặt cookie hustalo_rt');
  return { ...user, id: body.data.user.id, accessToken: body.data.accessToken, refreshToken };
}

/** Gọi REST bằng access token của `user` (chuẩn bị dữ liệu nhanh, không qua UI). */
export async function api<T>(
  request: APIRequestContext,
  user: RegisteredUser,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<T> {
  const res = await request.fetch(`/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${user.accessToken}` },
    ...(data === undefined ? {} : { data }),
  });
  expect(res.ok(), `${method} ${path} → ${res.status()} ${await res.text()}`).toBe(true);
  return ((await res.json()) as { data: T }).data;
}

/** Chờ handshake Socket.IO thành công (gói CONNECT "40{…}") trên WebSocket mở sau lời gọi này. */
export async function waitForSocketConnected(page: Page): Promise<void> {
  const ws: WebSocket = await page.waitForEvent('websocket', (w) => w.url().includes('/socket.io/'));
  await ws.waitForEvent('framereceived', (f) => typeof f.payload === 'string' && f.payload.startsWith('40'));
}

export interface Party {
  user: RegisteredUser;
  ctx: BrowserContext;
  page: Page;
  /** Event `call:*` đi/đến theo thứ tự ("→ call:offer", "← call:accept"); chỉ tên event, không ghi SDP/candidate. */
  callEvents: string[];
}

/** Ghi tên event `call:*` trên socket của trang (để chẩn đoán khi test cuộc gọi lỗi). */
function recordCallEvents(page: Page): string[] {
  const out: string[] = [];
  const nameOf = (payload: string | Buffer): string | null => {
    if (typeof payload !== 'string') return null;
    const m = /^4[23]\d*\["(call:[a-z]+)"/.exec(payload);
    return m?.[1] ?? null;
  };
  page.on('websocket', (ws) => {
    if (!ws.url().includes('/socket.io/')) return;
    ws.on('framesent', (f) => {
      const n = nameOf(f.payload);
      if (n) out.push(`→ ${n}`);
    });
    ws.on('framereceived', (f) => {
      const n = nameOf(f.payload);
      if (n) out.push(`← ${n}`);
    });
  });
  return out;
}

/** Mở trang `path` cho `user` trong context mới, đã đăng nhập (refresh token nạp trước khi trang chạy). */
export async function openParty(browser: Browser, user: RegisteredUser, path = '/chats'): Promise<Party> {
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  // Cookie giống server đặt khi đăng nhập (hustalo-server src/utils/refresh-cookie.ts); server xoay nó sau mỗi lần dùng.
  await ctx.addCookies([
    {
      name: 'hustalo_rt',
      value: user.refreshToken,
      domain: BASE_URL.hostname,
      path: '/api/v1/auth',
      httpOnly: true,
      secure: BASE_URL.protocol === 'https:',
      sameSite: 'Strict',
    },
  ]);
  // Cờ đã đăng nhập, khóa trùng với src/lib/api/token-storage.ts.
  await ctx.addInitScript(() => {
    localStorage.setItem('hustalo.session', '1');
  });
  const page = await ctx.newPage();
  const callEvents = recordCallEvents(page);
  const connected = waitForSocketConnected(page);
  await page.goto(path);
  await connected;
  return { user, ctx, page, callEvents };
}

/** Hai người dùng mới; alice và bob đã có hội thoại DIRECT (tạo qua REST), mỗi người mở phòng đó. */
export async function twoUsers(
  browser: Browser,
  request: APIRequestContext,
): Promise<{ alice: Party; bob: Party; conversationId: string }> {
  const a = await registerViaApi(request, newUser('Alice'));
  const b = await registerViaApi(request, newUser('Bob'));
  const { conversation } = await api<{ conversation: { _id: string } }>(request, a, 'POST', '/conversations/direct', {
    userId: b.id,
  });
  const conversationId = conversation._id;
  const alice = await openParty(browser, a, `/chats/${conversationId}`);
  const bob = await openParty(browser, b, `/chats/${conversationId}`);
  return { alice, bob, conversationId };
}

type Stat = Record<string, unknown>;

/** pc.getStats() của cuộc gọi đang diễn ra (window.__hustaloCallStats, chỉ có ở bản dev). */
export async function callStats(page: Page): Promise<Stat[]> {
  return page.evaluate(async () => {
    const fn = (window as unknown as { __hustaloCallStats?: () => Promise<RTCStats[]> }).__hustaloCallStats;
    return fn ? ((await fn()) as unknown as Record<string, unknown>[]) : [];
  });
}

/** Tổng bytesReceived của inbound-rtp theo kind. */
export async function inboundBytes(page: Page, kind: 'audio' | 'video'): Promise<number> {
  const stats = await callStats(page);
  return stats
    .filter((s) => s.type === 'inbound-rtp' && s.kind === kind)
    .reduce((n, s) => n + (typeof s.bytesReceived === 'number' ? s.bytesReceived : 0), 0);
}

/** Chờ bytesReceived của `kind` tăng so với lúc gọi hàm (media đang chảy về `page`). */
export async function expectMediaFlowing(page: Page, kind: 'audio' | 'video', timeout = 15_000): Promise<void> {
  const start = await inboundBytes(page, kind);
  await expect.poll(() => inboundBytes(page, kind), { timeout }).toBeGreaterThan(start);
}
