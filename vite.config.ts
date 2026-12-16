// vite.config.ts (repo HustAlo-client)
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Chứng chỉ mkcert cho HTTPS dev (gọi điện từ điện thoại trong LAN cần secure context). Mặc định <client>/certs,
// đổi bằng HUSTALO_CERT_DIR.
const certDir = process.env.HUSTALO_CERT_DIR ?? fileURLToPath(new URL('./certs', import.meta.url));
const certFile = join(certDir, 'localhost+lan.pem');
const keyFile = join(certDir, 'localhost+lan-key.pem');

// hustalo-server (PORT mặc định 5000, src/config/env.ts). Đổi bằng biến môi trường HUSTALO_API_TARGET khi chạy server
// ở cổng/máy khác.
const API_TARGET = process.env.HUSTALO_API_TARGET ?? 'http://localhost:5000';

export default defineConfig(({ command, mode }) => {
  // DG-01: HTTP mặc định; HTTPS chỉ khi VITE_HTTPS=1 (client/.env hoặc biến môi trường). `vite build` không cần chứng chỉ.
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  const https = command === 'serve' && env.VITE_HTTPS === '1';
  if (https && (!existsSync(certFile) || !existsSync(keyFile))) {
    throw new Error(
      `VITE_HTTPS=1 nhưng thiếu ${certFile} / ${keyFile}. Tạo bằng: mkcert -install && mkcert -cert-file ${certFile} -key-file ${keyFile} localhost <IP LAN>`,
    );
  }

  return {
    plugins: [react()],
    server: {
      host: true, // lắng nghe 0.0.0.0 để điện thoại trong LAN truy cập được (cần VITE_HTTPS=1)
      port: 5173,
      strictPort: true,
      ...(https ? { https: { cert: readFileSync(certFile), key: readFileSync(keyFile) } } : {}),
      proxy: {
        // xfwd tắt: server không bật `trust proxy`, X-Forwarded-For làm express-rate-limit báo lỗi cấu hình.
        '/api': { target: API_TARGET, changeOrigin: false },
        // Ảnh đại diện / tệp đính kèm lưu cục bộ được server phục vụ tĩnh ở /uploads (app.ts).
        '/uploads': { target: API_TARGET, changeOrigin: false },
        '/socket.io': { target: API_TARGET, ws: true, changeOrigin: false },
      },
    },
    preview: { port: 4173, strictPort: true },
    build: { sourcemap: true, target: 'es2022' },
  };
});
