# HUSTALO Client — Quy tắc cho AI Agent

## Nguồn sự thật
- Backend là repo `hustalo-server` (mặc định `../hustalo-server`, đổi bằng `HUSTALO_SERVER_DIR`). Backend là chuẩn:
  không sửa backend từ repo này, không suy diễn endpoint/event không có trong backend.
- Đọc trước khi code: `../hustalo-server/src/routes/*.ts`, `src/validators/*.ts` (Zod), `src/sockets/index.ts`
  (event Socket.IO), `src/models/*.ts`, `docs/socket-events.md`.
- Hợp đồng phía client nằm ở `src/lib/api/contract.ts` (kiểu, hằng số, tên event) và `src/lib/api/mappers.ts`
  (map document Mongo `_id`/populated → kiểu client). Khi backend đổi, sửa hai file này trước rồi mới tới UI.
- `server.version` = SHA commit `hustalo-server` mà CI dùng cho E2E; cập nhật khi đồng bộ theo backend mới.

## Hợp đồng chính với hustalo-server
- REST `/api/v1`: thành công `{ success: true, data }`; lỗi `{ success: false, error: { code, message, details } }`.
  429 của express-rate-limit là text thuần + header `RateLimit-Reset`.
- Auth: access token JWT (15 phút) chỉ ở RAM; refresh token xoay vòng trong cookie `HttpOnly` (`hustalo_rt`,
  path `/api/v1/auth`), JavaScript không đọc được; localStorage chỉ giữ cờ đã đăng nhập (`src/lib/api/token-storage.ts`). Socket handshake `auth.token`.
- Lịch sử tin nhắn phân trang bằng `cursor` (`meta.nextCursor`), không dùng `skip`.
- Cuộc gọi: `call:invite/accept/reject/busy/end` có ACK; `call:offer/answer/ice` gửi thẳng tới `targetUserId`;
  server tự kết thúc cuộc gọi không trả lời sau 30 s (`call:end` status `MISSED`).

## Quy trình mỗi tác vụ
1. Đọc code backend liên quan, xác định endpoint/event/validator.
2. Lập kế hoạch, liệt kê file sẽ tạo/sửa.
3. Viết/sửa test trước, rồi code cho pass.
4. Chạy `npm run typecheck && npm run lint && npm test` — phải xanh mới báo xong. Đổi luồng realtime/cuộc gọi thì chạy
   thêm `npm run test:e2e`.

## Cấm
- Commit secret, log token/nội dung tin nhắn/SDP.
- Dùng `dangerouslySetInnerHTML` với dữ liệu người dùng.
- `skip`-based pagination cho lịch sử tin nhắn.
- Mock dữ liệu thay cho API thật khi backend đã hỗ trợ.

## Lệnh
- Backend (trong `../hustalo-server`): MongoDB (`docker compose up -d mongo` hoặc Mongo cục bộ), `.env` từ
  `.env.example`, rồi `npm run dev` (cổng 5000).
- Client: `npm run dev` (5173, proxy `/api`, `/uploads`, `/socket.io` → `HUSTALO_API_TARGET`, mặc định
  `http://localhost:5000`) | Test: `npm test` | E2E: `npm run test:e2e` (Chromium; tự khởi động backend + Vite nếu chưa
  chạy).
- Server giới hạn 30 req/phút cho `/auth` và 300 req/10 phút cho `/api/v1` mỗi IP: chạy E2E nhiều lần liên tiếp thì
  khởi động lại backend (bộ đếm nằm trong RAM).
