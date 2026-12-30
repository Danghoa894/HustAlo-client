# HustAlo Client

Giao diện web của HustAlo, ứng dụng nhắn tin và gọi thoại/video thời gian thực. Đây là SPA viết bằng React +
TypeScript, giao tiếp với backend [hustalo-server](https://github.com/dienkudo123/hustalo-server) qua REST, Socket.IO
và WebRTC.

## Tính năng

- **Tài khoản:** đăng ký có xác thực email bằng mã OTP, đăng nhập, tự khôi phục phiên sau khi tải lại trang, đổi mật
  khẩu, đổi tên và ảnh đại diện (≤ 10 MB).
- **Bạn bè:** tìm người dùng; gửi, hủy, chấp nhận, từ chối lời mời; chặn, bỏ chặn và xem danh sách đã chặn.
- **Nhắn tin:** văn bản, emoji, ảnh và tệp (≤ 25 MB), trả lời, thả cảm xúc, sửa (trong 15 phút), thu hồi (trong 24 giờ),
  tìm tin trong hội thoại; cột thông tin gom ảnh và tệp đã chia sẻ.
- **Trạng thái:** đang soạn, đã nhận, đã xem, online/offline.
- **Mất mạng:** tin văn bản chưa gửi được lưu trong IndexedDB và tự gửi lại khi có kết nối.
- **Nhóm:** tạo nhóm, xem thành viên; rời nhóm (quyền trưởng nhóm tự chuyển cho người khác); trưởng nhóm đổi tên nhóm, thêm
  và xóa thành viên.
- **Cuộc gọi 1–1:** thoại, video, chia sẻ màn hình, đổi camera/loa, tự kết nối lại, lịch sử cuộc gọi.
- **Thông báo:** âm báo và thông báo của trình duyệt khi có tin mới.
- **Giao diện:** sáng, tối hoặc theo hệ thống; chọn màu chủ đạo và cỡ chữ tin nhắn; dùng được trên máy tính và điện thoại.

## Công nghệ

| Nhóm             | Thư viện                                              |
| ---------------- | ----------------------------------------------------- |
| UI               | React 18, React Router 7, Tailwind CSS 3              |
| Dữ liệu          | TanStack Query 5, Zustand 5, IndexedDB                |
| Thời gian thực   | Socket.IO Client 4, WebRTC                            |
| Build            | Vite 7, TypeScript 5                                  |
| Kiểm thử và lint | Vitest, Testing Library, Playwright, ESLint, Prettier |

## Bắt đầu

### Yêu cầu

- Node.js 22 và npm ≥ 10 (`.npmrc` bật `engine-strict`, sai phiên bản sẽ không cài được)
- MongoDB, chạy cục bộ hoặc bằng Docker
- Mã nguồn `hustalo-server` đặt cạnh thư mục này:

```text
HustAlo/
├── HustAlo-client/
└── hustalo-server/
```

### 1. Chạy backend

Trong thư mục `hustalo-server`:

```bash
npm install
cp .env.example .env
docker compose up -d mongo
```

Sửa `.env` trước khi chạy tiếp:

- `MONGODB_URI=mongodb://127.0.0.1:27017/hustalo`
- `JWT_ACCESS_SECRET`: chuỗi ngẫu nhiên ít nhất 32 ký tự

```bash
npm run dev
```

Backend chạy ở <http://localhost:5000>. Khi phát triển, xác thực email là tùy chọn: nếu chưa cấu hình SMTP, mã OTP hiện
ngay trên trang đăng ký. Với `NODE_ENV=production`, backend chỉ khởi động khi có `REQUIRE_EMAIL_OTP=true`, `SMTP_USER` và
`SMTP_PASS`. Xem thêm README của `hustalo-server`.

### 2. Chạy client

Trong thư mục `HustAlo-client`:

```bash
npm ci
npm run dev
```

Mở <http://localhost:5173>. Vite chuyển tiếp `/api`, `/uploads` và `/socket.io` sang backend. Không cần tạo `.env` nếu
dùng cấu hình mặc định.

## Cấu hình

Các biến `VITE_*` đặt trong `.env` (chép từ `.env.example`). Chúng được đưa vào bundle trình duyệt, vì vậy **không đặt
secret ở đây**.

| Biến              | Mặc định    | Ý nghĩa                          |
| ----------------- | ----------- | -------------------------------- |
| `VITE_API_URL`    | `/api/v1`   | Địa chỉ gốc của REST API         |
| `VITE_SOCKET_URL` | cùng origin | Địa chỉ Socket.IO                |
| `VITE_HTTPS`      | tắt         | Đặt `1` để dev server chạy HTTPS |

Các biến sau chỉ dùng cho công cụ và phải đặt làm **biến môi trường của shell**, vì Vite và Playwright không đọc chúng từ
`.env`:

| Biến                 | Mặc định                | Ý nghĩa                                              |
| -------------------- | ----------------------- | ---------------------------------------------------- |
| `HUSTALO_API_TARGET` | `http://localhost:5000` | Backend mà proxy của Vite trỏ tới                    |
| `HUSTALO_SERVER_DIR` | `../hustalo-server`     | Thư mục backend, dùng cho E2E và bước quét secret    |
| `HUSTALO_CERT_DIR`   | `./certs`               | Thư mục chứng chỉ HTTPS                              |
| `E2E_BASE_URL`       | `http://localhost:5173` | Địa chỉ E2E; nếu đặt, Playwright không tự bật server |

### Thử cuộc gọi trên điện thoại trong LAN

Trình duyệt chỉ cho dùng micro và camera trên `localhost` hoặc HTTPS, nên cần chứng chỉ từ
[mkcert](https://github.com/FiloSottile/mkcert):

```bash
mkdir certs
mkcert -install
mkcert -cert-file certs/localhost+lan.pem -key-file certs/localhost+lan-key.pem localhost <IP-LAN>
```

Đặt `VITE_HTTPS=1` trong `.env`, chạy lại `npm run dev` rồi mở `https://<IP-LAN>:5173` trên điện thoại. Điện thoại cũng
phải tin cậy chứng chỉ gốc của mkcert.

## Lệnh

| Lệnh                | Tác dụng                                                              |
| ------------------- | --------------------------------------------------------------------- |
| `npm run dev`       | Chạy dev server ở cổng 5173                                           |
| `npm run build`     | Kiểm tra kiểu, build vào `dist/`, quét secret, kiểm tra dung lượng JS |
| `npm run preview`   | Phục vụ `dist/` ở cổng 4173, proxy API như dev server                 |
| `npm run typecheck` | Kiểm tra kiểu TypeScript                                              |
| `npm run lint`      | Chạy ESLint và kiểm tra định dạng Prettier                            |
| `npm run format`    | Định dạng lại mã nguồn                                                |
| `npm test`          | Chạy unit test                                                        |
| `npm run test:e2e`  | Chạy E2E trên Chromium với backend thật                               |
| `npm run sounds`    | Sinh lại âm báo cuộc gọi trong `public/sounds/`                       |

Build thất bại nếu JS khởi tạo vượt 300 KB sau gzip, hoặc nếu phát hiện secret của backend trong `dist/`.

### Chạy E2E

Cần MongoDB đang chạy và `hustalo-server` đã cài dependency, có `.env`. Playwright tự bật backend và Vite nếu chưa chạy.

```bash
npx playwright install chromium
npm run test:e2e
```

Backend giới hạn số request theo IP (30 request/phút cho `/auth`). Nếu chạy E2E nhiều lần liên tiếp mà gặp lỗi 429, hãy
khởi động lại backend.

## Cấu trúc mã nguồn

```text
src/
├── components/   Thành phần UI dùng chung và khung trang
├── features/     Chức năng: auth, calls, chat, conversations, friends, groups, presence, settings
├── i18n/         Chuỗi tiếng Việt và thông báo lỗi
├── lib/          api, socket, webrtc, outbox, theme, time…
├── routes/       Bảng route và guard đăng nhập
├── stores/       Trạng thái cục bộ (Zustand)
└── test/         Tiện ích dùng chung cho unit test
e2e/              Kịch bản Playwright
scripts/          Kiểm tra bundle, sinh âm báo
```

Hợp đồng với backend nằm ở hai file. Khi API thay đổi, sửa chúng trước rồi mới sửa UI:

- `src/lib/api/contract.ts`: kiểu dữ liệu, hằng số, tên event Socket.IO
- `src/lib/api/mappers.ts`: chuyển dữ liệu của server sang kiểu dùng trong client

## Phiên đăng nhập

- **Access token** (15 phút) chỉ nằm trong RAM, dùng cho REST và Socket.IO.
- **Refresh token** (7 ngày, đổi mới sau mỗi lần dùng) nằm trong cookie `HttpOnly; SameSite=Strict` do backend đặt, nên
  JavaScript không đọc được. `localStorage` chỉ giữ cờ `hustalo.session` cho biết đã đăng nhập, không giữ token.
- Client tự làm mới phiên trước khi access token hết hạn 60 giây hoặc khi API trả 401. Web Locks bảo đảm mỗi lúc chỉ một
  tab làm mới.

Vì dùng cookie, client và API nên chạy **cùng origin** qua proxy của Vite hoặc reverse proxy. Client này cần phiên bản
`hustalo-server` có hỗ trợ cookie; bản cũ nhận refresh token trong body nên không tương thích.

## Hạn chế đã biết

- Tin nhắn chưa mã hóa đầu cuối.
- Ai có đường dẫn đều mở được tệp đã tải lên.
- Đổi mật khẩu chưa đăng xuất các phiên khác.
- Chặn người dùng không áp dụng trong nhóm chung.
- Cuộc gọi qua TURN giữa hai mạng khác nhau chưa được kiểm thử; E2E chỉ chạy trên Chromium.

## Docker

```bash
docker build -t hustalo-client .
docker run --rm -p 8080:8080 hustalo-client
```

Image chỉ phục vụ file tĩnh ở cổng 8080. Khi triển khai, cần một reverse proxy phía trước để xử lý HTTPS và chuyển
`/api`, `/uploads`, `/socket.io` (có WebSocket) sang backend.

## CI

- `ci.yml`: chạy typecheck, lint, unit test, build, audit và E2E cho mọi pull request và mỗi lần push lên `main`.
- `docker.yml`: build và đẩy image lên Docker Hub sau khi CI trên `main` thành công.

E2E trong CI dùng đúng commit backend ghi trong `server.version`. Cập nhật file này khi chuyển sang phiên bản backend mới.

## Giấy phép

[GPL-3.0](LICENSE)
