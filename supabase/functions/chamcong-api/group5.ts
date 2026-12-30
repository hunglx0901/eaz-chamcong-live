import { sql, ok, fail, authErr, denyErr, verifyToken, leadHasChannel, nowString, todayStr } from "./lib.ts";

const num = (v: unknown) => Number(v) || 0;

/* Đối chiếu ca live với TikTok. Gooby Vietnam lấy số từ public.live_perf_api (hệ thống đồng bộ TikTok mỗi giờ, cùng nguồn với API chỉ số live);
   kênh khác dùng file do lead/owner tải lên vì API chưa gồm shop Lazymom và Rouya. */
const API_CHANNELS: Record<string, string> = { "Gooby Vietnam": "goobyvietnam" };
const absDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 60000;
const isoOf = (abs: number) => new Date(abs * 60000).toISOString().slice(0, 10);
const isDate = (s: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));

/** Phiên đang live có end_time = 1970: coi như kết thúc ở lần cập nhật cuối, vì GMV cũng mới tính tới lúc đó. */
async function apiSessions(kenh: string, from: string, to: string) {
  const r = await sql`select room_id, floor(extract(epoch from start_time)/60)::int+420 s, floor(extract(epoch from case when end_time>=start_time then end_time else updated_at end)/60)::int+420 e,
      coalesce(nullif(raw->'s'->'gmv'->>'amount','')::numeric,0) g
    from public.live_perf_api where channel=${kenh} and start_time>=${from + "T00:00:00+07:00"}::timestamptz and start_time<${isoOf(absDay(to) + 1440) + "T00:00:00+07:00"}::timestamptz order by start_time`;
  const u = await sql`select floor(extract(epoch from max(updated_at))/60)::int+420 u from public.live_perf_api where channel=${kenh}`;
  return { sessions: r.map((x: any) => [String(x.room_id), num(x.s), Math.max(num(x.s), num(x.e)), Math.max(0, Math.round(num(x.g)))]), upd: num(u[0]?.u) };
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
        by[c] = { channel: c, sessions: a.sessions, ranges: [{ from: prev, to, cut: a.upd && a.upd < absDay(to) + 2880 ? a.upd : null, src: "api" }] };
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

/* ---------- Trạng thái xử lý cảnh báo (tab Cảnh báo) ----------
   Khoá: dai|gmv|tk:<mã ca>, trung:<mã ca>|<mã ca>, trong|dot:<kênh>:<phút bắt đầu>. Kênh của cảnh báo theo ca lấy từ ca_live, không tin số trình duyệt gửi lên. */
const alertRow = (r: any) => ({ key: r.khoa, done: !!r.xong, note: r.ghi_chu, sig: r.dau_vet, by: r.nguoi_xu_ly, at: r.luc_xu_ly, noteBy: r.nguoi_sua, noteAt: r.luc_sua });

export async function getAlertStatus(token: string) {
  const auth = await verifyToken(token); if (!auth) return authErr();
  if (auth.role === "staff") return denyErr();
  const r = await sql`select * from chamcong.canh_bao_xu_ly`;
  return ok({ rows: r.filter((x: any) => auth.role !== "lead" || String(x.kenh).split("|").every((c) => leadHasChannel(auth, c))).map(alertRow) });
}

/** Lưu trạng thái + ghi chú của 1 cảnh báo. Bỏ đánh dấu và xoá hết ghi chú thì xoá luôn dòng. */
export async function saveAlertStatus(token: string, rec: any) {
  const auth = await verifyToken(token); if (!auth) return authErr();
  if (auth.role !== "owner" && auth.role !== "lead") return denyErr();
  const key = String(rec?.key || ""), m = key.match(/^(dai|gmv|tk|trung|trong|dot):(.+)$/);
  if (!m || key.length > 300) return fail("Cảnh báo không hợp lệ.");
  let kenh: string[];
  if (m[1] === "trong" || m[1] === "dot") {
    const c = m[2].match(/^(.+):\d+$/); if (!c) return fail("Cảnh báo không hợp lệ.");
    kenh = (await sql`select ten from chamcong.kenh where ten=${c[1]}`).map((x: any) => String(x.ten));
    if (!kenh.length) return fail("Không có kênh này.");
  } else {
    const ids = [...new Set(m[2].split("|"))];
    const s = await sql`select id,kenh from chamcong.ca_live where id = any(${ids})`;
    if (ids.length !== (m[1] === "trung" ? 2 : 1) || s.length !== ids.length) return fail("Ca này không còn trong hệ thống. Tải lại trang để cập nhật cảnh báo.");
    kenh = [...new Set(s.map((x: any) => String(x.kenh ?? "")))] as string[];
  }
  if (auth.role === "lead" && !kenh.every((c) => leadHasChannel(auth, c))) return denyErr();
  const done = !!rec.done, note = String(rec.note ?? "").trim().slice(0, 500), sig = String(rec.sig ?? "").slice(0, 500), now = nowString();
  if (!done && !note) { await sql`delete from chamcong.canh_bao_xu_ly where khoa=${key}`; return ok({ row: null }); }
  // Đã xử lý rồi mà chỉ sửa ghi chú: giữ nguyên người và lúc xử lý.
  const r = await sql`insert into chamcong.canh_bao_xu_ly as t (khoa,kenh,xong,ghi_chu,dau_vet,nguoi_xu_ly,luc_xu_ly,nguoi_sua,luc_sua)
      values(${key},${kenh.join("|")},${done},${note},${sig},${done ? auth.username : ""},${done ? now : ""},${auth.username},${now})
    on conflict (khoa) do update set kenh=excluded.kenh, xong=excluded.xong, ghi_chu=excluded.ghi_chu, dau_vet=excluded.dau_vet,
      nguoi_xu_ly=case when t.xong and excluded.xong and t.dau_vet=excluded.dau_vet then t.nguoi_xu_ly else excluded.nguoi_xu_ly end,
      luc_xu_ly=case when t.xong and excluded.xong and t.dau_vet=excluded.dau_vet then t.luc_xu_ly else excluded.luc_xu_ly end,
      nguoi_sua=excluded.nguoi_sua, luc_sua=excluded.luc_sua
    returning *`;
  return ok({ row: alertRow(r[0]) });
}
