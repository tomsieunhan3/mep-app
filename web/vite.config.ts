import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Mã phiên bản = thời điểm build. Bản build ghi kèm /version.json để app đang mở tự phát hiện có bản mới. */
const BUILD_TIME = new Date().toISOString();
const versionFile = (): Plugin => ({
  name: 'app-version',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: BUILD_TIME }) });
  },
});

export default defineConfig(({ command }) => ({
  plugins: [react(), versionFile()],
  define: { __APP_VERSION__: JSON.stringify(command === 'build' ? BUILD_TIME : 'dev') },
  server: { port: 5173 },
}));
