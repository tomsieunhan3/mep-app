// Lấy địa chỉ Worker từ kết quả `wrangler deploy` rồi ghi vào web/src/config/workerUrl.ts (chạy bởi TRIEN-KHAI-WORKER.bat)
import fs from 'node:fs';
const out = process.env.WRANGLER_OUTPUT_FILE_PATH, ts = new URL('../web/src/config/workerUrl.ts', import.meta.url);
const url = out && fs.existsSync(out) ? fs.readFileSync(out, 'utf8').match(/https:\/\/[\w.-]+\.workers\.dev/)?.[0] : null;
if (!url) { console.log('[!] Khong tim thay dia chi Worker trong ket qua trien khai.'); process.exit(1); }
const s = fs.readFileSync(ts, 'utf8'), n = s.replace(/const DEPLOYED = '[^']*';/, `const DEPLOYED = '${url}';`);
if (!n.includes(url)) { console.log('[!] Khong ghi duoc vao workerUrl.ts'); process.exit(1); }
if (n !== s) fs.writeFileSync(ts, n);
console.log(`Dia chi Worker: ${url}`);
