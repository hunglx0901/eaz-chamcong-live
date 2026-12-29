# EAZ Chấm công Livestream

Hệ thống chấm công & tính lương livestream (Gooby Vietnam / EAZ).

| Thư mục | Nội dung |
|---|---|
| `docs/` | Giao diện web tĩnh (chạy được trên GitHub Pages). `assets/shim.js` thay `google.script.run` bằng lời gọi tới Supabase |
| `supabase/functions/chamcong-api/` | Máy chủ (Edge Function). Hiện đã có nhóm 1: đăng nhập, tài khoản, nhân sự, kênh, ca live, check-in/out |
| `supabase/migrations/` | Cấu trúc bảng (schema `chamcong`) |
| `apps-script-cu/` | Bản Apps Script cũ (vẫn chạy song song trong lúc chuyển đổi) |

Dữ liệu: Supabase project `jnzeawdffiwnblrlwtgx`, schema `chamcong` (RLS bật, chỉ Edge Function truy cập).

## Trạng thái chuyển đổi
- [x] Giai đoạn 1: đăng nhập, nhân sự, kênh, ca live, check-in/out, tài khoản
- [x] Giai đoạn 2: yêu cầu sửa ca, import ca
- [x] Giai đoạn 3: bảng lương, chốt tháng, xuất Excel, lương cứng/thử việc/ngày lễ
- [ ] Telegram, TikTok Live Data, chuyển tên miền live.eaztiktok.online

## Đưa máy chủ lên (Edge Function `chamcong-api`)
Mã nguồn chuẩn nằm ở `supabase/functions/chamcong-api/`. Bản đang chạy từ v13 được nén từng tệp bằng
`esbuild <tệp>.ts --format=esm --target=es2022 --charset=utf8 --minify` (trừ `index.ts`), phải gửi đủ 7 tệp trong một lần, `verify_jwt=false`.

## Bản máy chủ v14 (nhánh `backend-v14`, CHƯA deploy)

Gồm: `group5.ts` (getLiveSessions, saveLiveSessions để đối chiếu ca live với TikTok) và sửa check-in 23:46–23:59 bị ghi sai ngày. Các bước đưa lên:
1. Chạy `supabase/migrations/20261229_phien_live_tiktok.sql`.
2. Thêm khoá API chỉ số live vào `chamcong.app_config`, key `live_api_key` (không ghi khoá vào repo).
3. Deploy Edge Function `chamcong-api` đủ 8 tệp (thêm `group5.ts`), verify_jwt=false.
4. Gộp nhánh vào `main`. Web không cần đổi: thấy máy chủ có getLiveSessions là tự chuyển từ lưu trong trình duyệt sang lưu chung.
