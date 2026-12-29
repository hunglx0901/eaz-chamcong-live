import { sql, ok, fail, authErr, denyErr, verifyToken, leadHasChannel, nowString, todayStr, timeStr } from "./lib.ts";

const num = (v: unknown) => Number(v) || 0;

/* Đối chiếu ca live với TikTok. Kênh có API lấy số tự động, kênh khác dùng file do lead/owner tải lên.
   Khoá API nằm trong chamcong.app_config (live_api_key), không đặt trong mã nguồn. */
const API_CHANNELS: Record<string, string> = { "Gooby Vietnam": "goobyvietnam" };
const API_URL = "https://jnzeawdffiwnblrlwtgx.supabase.co/functions/v1/live-metrics-api";
const absDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 60000;
const isoOf = (abs: number) => new Date(abs * 60000).toISOString().slice(0, 10);
const nowAbs = () => { const t = timeStr().split(":"); return absDay(todayStr()) + +t[0] * 60 + +t[1]; };
const absOf = (s: string) => absDay(s) + +s.slice(11, 13) * 60 + +s.slice(14, 16); // "2026-12-28T06:11:39+07:00" đã là giờ VN
const isDate = (s: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));

const cache: Record<string, { at: number; v: any }> = {};
async function apiSessions(kenh: string, from: string, to: string) {
  const k = kenh + from + to, c = cache[k]; if (c && Date.now() - c.at < 10 * 60000) return c.v;
  const cfg = await sql`select key,value from chamcong.app_config where key in ('live_api_key','live_api_url')`;
  const o: Record<string, string> = {}; cfg.forEach((r: any) => (o[r.key] = String(r.value || "")));
  if (!o.live_api_key) throw new Error("chưa cấu hình khoá API");
  const out: any[] = [], now = nowAbs(); let page = 1, pages = 1, upd = 0;
  do {
    const r = await fetch(`${o.live_api_url || API_URL}?mode=phien&from=${from}&to=${to}&kenh=${encodeURIComponent(kenh)}&page=${page}&page_size=1000`, { headers: { "x-api-key": o.live_api_key }, signal: AbortSignal.timeout(20000) });
    const j: any = await r.json(); if (!j.ok) throw new Error(j.error || "lỗi " + r.status);
    j.data.forEach((x: any) => {
      if (x.updated_at) upd = Math.max(upd, absOf(x.updated_at));
      out.push([String(x.room_id), absOf(x.start_time), x.end_time ? absOf(x.end_time) : now, Math.round(num(x.gmv))]);
    });
    pages = num(j.total_pages) || 1;
  } while (++page <= pages && page <= 20);
  const v = { sessions: out, upd: upd || now }; cache[k] = { at: Date.now(), v }; return v;
}

/** Số TikTok của 1 tháng (lấy dư 1 ngày trước, để có phiên mở từ đêm hôm trước). */
export async function getLiveSessions(token: string, month: string) {
  const auth = await verifyToken(token); if (!auth) return authErr();
  if (auth.role === "staff") return denyErr();
  if (!/^\d{4}-\d{2}$/.test(String(month || ""))) return fail("Tháng không hợp lệ.");
  const see = (c: string) => auth.role !== "lead" || leadHasChannel(auth, c);
  const first = month + "-01", prev = isoOf(absDay(first) - 1440), next = isoOf(absDay(first) + 1440 * 32).slice(0, 7) + "-01", last = isoOf(absDay(next) - 1440), today = todayStr();
  const by: Record<string, any> = {}, ch = (c: string) => (by[c] = by[c] || { channel: c, sessions: [], ranges: [] });
  const s = await sql`select kenh,room_id,bat_dau,ket_thuc,gmv from chamcong.phien_live where bat_dau>=${absDay(prev)} and bat_dau<${absDay(next)}`;
  const f = await sql`select kenh,tu,den,cat_luc,so_phien,nguoi_tai,tai_luc from chamcong.phien_live_file where tu<${next} and den>=${prev} order by tai_luc`;
  f.forEach((r: any) => { if (see(r.kenh)) ch(r.kenh).ranges.push({ from: r.tu, to: r.den, cut: r.cat_luc == null ? null : num(r.cat_luc), src: "file", by: r.nguoi_tai, at: String(r.tai_luc || "").slice(0, 10), n: num(r.so_phien) }); });
  s.forEach((r: any) => { if (by[r.kenh]) by[r.kenh].sessions.push([r.room_id, num(r.bat_dau), num(r.ket_thuc), num(r.gmv)]); });
  let apiError = "";
  if (first <= today) {
    for (const c of Object.keys(API_CHANNELS)) {
      if (!see(c)) continue;
      try {
        const to = last < today ? last : today, a = await apiSessions(API_CHANNELS[c], prev, to);
        // Số API cập nhật mỗi giờ: ca của ngày chưa chốt số chỉ xét khi kết thúc trước lần cập nhật cuối.
        by[c] = { channel: c, sessions: a.sessions, ranges: [{ from: prev, to, cut: to === today ? a.upd : null, src: "api" }] };
      } catch (e) { apiError = (e as Error).message; }
    }
  }
  return ok({ channels: Object.values(by), apiError });
}

/** Lưu file lịch sử live của 1 kênh; tải lại cùng khoảng ngày thì thay số cũ. */
export async function saveLiveSessions(token: string, rec: any) {
  const auth = await verifyToken(token); if (!auth) return authErr();
  if (auth.role !== "owner" && auth.role !== "lead") return denyErr();
  const kenh = String(rec?.channel || "").trim(), from = String(rec?.from || ""), to = String(rec?.to || "");
  if (!kenh) return fail("Thiếu kênh.");
  if (auth.role === "lead" && !leadHasChannel(auth, kenh)) return denyErr();
  if (!(await sql`select 1 from chamcong.kenh where ten=${kenh}`).length) return fail("Không có kênh này.");
  if (!isDate(from) || !isDate(to) || to < from || absDay(to) - absDay(from) > 1440 * 400) return fail("Khoảng ngày trong file không hợp lệ.");
  const a = absDay(from), b = absDay(to) + 1440, seen: Record<string, boolean> = {};
  const rows = (Array.isArray(rec.sessions) ? rec.sessions : []).map((x: any) => ({ kenh, room_id: String(x?.[0] || "").trim().slice(0, 60), bat_dau: Math.round(num(x?.[1])), ket_thuc: Math.round(num(x?.[2])), gmv: Math.max(0, Math.round(num(x?.[3]))) }))
    .filter((x: any) => x.room_id && x.bat_dau >= a && x.bat_dau < b && x.ket_thuc >= x.bat_dau && !seen[x.room_id] && (seen[x.room_id] = true));
  if (!rows.length) return fail("File không có phiên live nào.");
  if (rows.length > 5000) return fail("File quá nhiều phiên. Tải từng tháng một.");
  const cut = rec.cut == null ? null : Math.round(num(rec.cut));
  await sql.begin(async (tx: any) => {
    await tx`delete from chamcong.phien_live where kenh=${kenh} and bat_dau>=${a} and bat_dau<${b}`;
    for (let i = 0; i < rows.length; i += 500) await tx`insert into chamcong.phien_live ${tx(rows.slice(i, i + 500), "kenh", "room_id", "bat_dau", "ket_thuc", "gmv")} on conflict (kenh,room_id) do update set bat_dau=excluded.bat_dau,ket_thuc=excluded.ket_thuc,gmv=excluded.gmv`;
    await tx`delete from chamcong.phien_live_file where kenh=${kenh} and tu>=${from} and den<=${to}`;
    await tx`insert into chamcong.phien_live_file(id,kenh,tu,den,cat_luc,so_phien,nguoi_tai,tai_luc) values(${crypto.randomUUID()},${kenh},${from},${to},${cut},${rows.length},${auth.username},${nowString()})`;
  });
  return ok({ n: rows.length });
}
