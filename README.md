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
`esbuild <tệp>.ts --format=esm --target=es2022 --charset=utf8 --minify`, phải gửi đủ 8 tệp trong một lần, `verify_jwt=false`.

## Đối chiếu ca live với TikTok (từ v14)

`group5.ts`: `getLiveSessions` / `saveLiveSessions`. Gooby Vietnam đọc thẳng `public.live_perf_api`; kênh khác lưu số từ file vào `chamcong.phien_live`, `chamcong.phien_live_file`
(migration `20261229_phien_live_tiktok.sql`). Phần tính lệch nằm ở `docs/assets/doichieu.js`.

## Trạng thái xử lý cảnh báo (từ v17)

`group5.ts`: `getAlertStatus` / `saveAlertStatus`, bảng `chamcong.canh_bao_xu_ly` (migration `20261230_canh_bao_xu_ly.sql`). Khoá cảnh báo gồm loại + mã ca (hoặc kênh + phút bắt đầu).
`dau_vet` là số liệu ca lúc đánh dấu; ca bị sửa sau đó thì cảnh báo tự mở lại. Owner và lead (đúng kênh) được sửa, admin chỉ xem.
