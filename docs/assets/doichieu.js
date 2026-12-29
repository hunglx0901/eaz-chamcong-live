/* ĐỐI CHIẾU CA LIVE VỚI SỐ TIKTOK — phần tính toán thuần, không đụng tới giao diện (app.js gọi vào đây).
   Mọi mốc giờ quy về "phút tuyệt đối" theo giờ Việt Nam. Phiên: { id, s, e, g } = mã phiên, phút bắt đầu, phút kết thúc, GMV. */
(function (root) {
  'use strict';
  function absDay(iso) { var p = String(iso).slice(0, 10).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 60000; }
  function hm(t) { var p = String(t || '').split(':'); return (+p[0] || 0) * 60 + (+p[1] || 0); }
  function isoOf(abs) { return new Date(Math.floor(abs) * 60000).toISOString().slice(0, 10); }
  function clock(abs) { return new Date(Math.floor(abs) * 60000).toISOString().slice(11, 16); }
  function addDay(iso, n) { return isoOf(absDay(iso) + n * 1440); }
  function span(r) { var s = absDay(r.date) + hm(r.start), e = absDay(r.date) + hm(r.end); if (e < s) e += 1440; return [s, e]; }

  /* ---------- đọc file TikTok (Creator-Live-Performance) ---------- */
  function money(v) {
    if (typeof v === 'number') return v;
    var t = String(v == null ? '' : v).replace(/[^\d.,-]/g, ''); if (!t) return 0;
    var d = t.lastIndexOf('.'), c = t.lastIndexOf(','), i = Math.max(d, c);
    if (i >= 0 && t.length - i - 1 !== 3) return Number(t.slice(0, i).replace(/[.,]/g, '') + '.' + t.slice(i + 1)) || 0; // phần sau dấu cuối là số lẻ
    return Number(t.replace(/[.,]/g, '')) || 0;
  }
  function when(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Math.round((v - 25569) * 1440);                    // ngày kiểu Excel
    if (v instanceof Date) return Math.round((v.getTime() - v.getTimezoneOffset() * 60000) / 60000);
    var t = String(v).trim(), m = t.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})[ T]+(\d{1,2}):(\d{2})/), y, mo, d;
    if (m) { y = m[1]; mo = m[2]; d = m[3]; } else { m = t.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})[ T,]+(\d{1,2}):(\d{2})/); if (!m) return null; y = m[3]; mo = m[2]; d = m[1]; }
    return Date.UTC(+y, +mo - 1, +d) / 60000 + (+m[4]) * 60 + (+m[5]);
  }
  /** rows: mảng dòng của sheet đầu; name: tên file (có mốc giờ xuất file, giờ UTC); nowAbs: phút hiện tại giờ VN. */
  function parse(rows, name, nowAbs) {
    var h = -1, col = {}, i, j, m;
    for (i = 0; i < Math.min(rows.length, 20) && h < 0; i++) {
      var c = {};
      for (j = 0; j < (rows[i] || []).length; j++) {
        var t = String(rows[i][j] == null ? '' : rows[i][j]).trim().toLowerCase();
        if (!t) continue;
        if (c.id == null && /room\s*id|(id|mã)\s*phòng|(id|mã)\s*phiên/.test(t)) c.id = j;
        else if (c.s == null && /start\s*time|bắt đầu/.test(t)) c.s = j;
        else if (c.e == null && /end\s*time|kết thúc/.test(t)) c.e = j;
        else if (c.g == null && /gmv/.test(t) && !/per |hour|giờ|gpm|\/|mỗi|24/.test(t)) c.g = j;
      }
      if (c.id != null && c.s != null && c.e != null && c.g != null) { h = i; col = c; }
    }
    if (h < 0) throw new Error('Không đọc được file này. Cần file lịch sử live của TikTok (Creator-Live-Performance), có cột Room ID, Start Time, End Time và GMV.');
    var ss = {}, bad = 0;
    for (i = h + 1; i < rows.length; i++) {
      var r = rows[i] || [], id = String(r[col.id] == null ? '' : r[col.id]).trim(), s = when(r[col.s]), e = when(r[col.e]);
      if (!id) continue;
      if (s == null || e == null || e < s) { bad++; continue; }
      ss[id] = { id: id, s: s, e: e, g: money(r[col.g]) };
    }
    var list = Object.keys(ss).map(function (k) { return ss[k]; }).sort(function (a, b) { return a.s - b.s; });
    if (!list.length) throw new Error('File không có phiên live nào.');
    var from = '', to = '';
    for (i = 0; i <= h && !from; i++) (rows[i] || []).forEach(function (v) { if (!from && (m = String(v == null ? '' : v).match(/(\d{4}-\d{2}-\d{2})\s*[~–—-]\s*(\d{4}-\d{2}-\d{2})/))) { from = m[1]; to = m[2]; } });
    if (!from) { from = isoOf(list[0].s); to = isoOf(list[list.length - 1].s); }
    // File tải khi ngày cuối chưa hết: chỉ đối chiếu các ca kết thúc trước lúc xuất file.
    var cut = null; m = String(name || '').match(/(20\d{6})(\d{2})(\d{2})\d{2}/);
    if (m) cut = Date.UTC(+m[1].slice(0, 4), +m[1].slice(4, 6) - 1, +m[1].slice(6, 8)) / 60000 + (+m[2]) * 60 + (+m[3]) + 420;
    else if (nowAbs && absDay(to) + 1440 > nowAbs) cut = Math.max.apply(null, list.map(function (x) { return x.e; }));
    if (cut != null && cut >= absDay(to) + 1440 + 360) cut = null; // xuất sau khi ngày cuối đã xong hẳn
    return { sessions: list, from: from, to: to, cut: cut, bad: bad };
  }

  /* ---------- đối chiếu ---------- */
  function rangeOf(ranges, iso) { return (ranges || []).filter(function (x) { return iso >= x.from && iso <= x.to; }); }
  function can(ranges, r, sp) { // ngày của ca đã có số TikTok và ca kết thúc trước lúc lấy số
    return rangeOf(ranges, r.date).some(function (x) {
      if (x.cut != null && sp[1] > x.cut) return false;
      if (r.date === x.from && hm(r.start) < 300 && !rangeOf(ranges, addDay(r.date, -1)).length) return false; // phiên mở từ đêm hôm trước không nằm trong file
      return true;
    });
  }
  /** GMV Host theo tốc độ/phút; lúc nhiều Host cùng live thì lấy trung bình, không cộng trùng (giống cách tính doanh số kênh). */
  function hostTotal(list) {
    var pts = {}, sum = 0; list.forEach(function (x) { pts[x.s] = 1; pts[x.e] = 1; });
    var p = Object.keys(pts).map(Number).sort(function (a, b) { return a - b; });
    for (var i = 0; i < p.length - 1; i++) { var k = 0, t = 0; list.forEach(function (x) { if (x.s <= p[i] && x.e >= p[i + 1]) { k++; t += x.g / (x.e - x.s); } }); if (k) sum += t / k * (p[i + 1] - p[i]); }
    return sum;
  }
  var MIN_DIFF = 3e6;
  function prep(shifts, ranges) {
    return shifts.filter(function (r) { return !r.open && r.end && r.start; }).map(function (r) {
      var sp = span(r); return { r: r, s: sp[0], e: sp[1], d: sp[1] - sp[0], g: Number(r.gmv) || 0, host: /host/i.test(r.position), ok: can(ranges, r, sp) };
    });
  }
  function est(x, sessions) { // số TikTok ước cho ca: chia GMV từng phiên theo số phút ca trùng với phiên
    var o = { exp: 0, cap: 0, cov: 0, ss: [] };
    sessions.forEach(function (q) {
      var ov = Math.min(x.e, q.e) - Math.max(x.s, q.s); if (ov <= 0) return;
      o.cov += ov; o.exp += q.g * ov / Math.max(1, q.e - q.s); if (ov >= 5) { o.cap += q.g; o.ss.push(q); }
    });
    return o;
  }
  /** Gom phiên thành từng ĐỢT live (các phiên cách nhau dưới 3 tiếng). Ngày sale phiên chạy xuyên đêm nên so theo đợt mới đúng, không so theo ngày.
   *  Mỗi ca Host thuộc đợt trùng giờ nhiều nhất. full = đã có đủ số TikTok và mọi ca Host trong đợt đã check-out. */
  function blocks(X, OH, sessions, ranges) {
    var B = [];
    sessions.slice().sort(function (a, b) { return a.s - b.s; }).forEach(function (q) { var b = B[B.length - 1]; if (b && q.s - b.e < 180) { b.e = Math.max(b.e, q.e); b.tk += q.g; } else B.push({ s: q.s, e: q.e, tk: q.g, h: [] }); });
    X.forEach(function (x) { var best = null, m = 0; B.forEach(function (b) { var ov = Math.min(x.e, b.e) - Math.max(x.s, b.s); if (ov > m) { m = ov; best = b; } }); x.b = best; if (best && x.host && x.d > 0) best.h.push(x); });
    B.forEach(function (b) {
      b.day = isoOf(b.s); b.sys = hostTotal(b.h);
      b.full = rangeOf(ranges, b.day).some(function (x) { return x.cut == null || b.e < x.cut - 2; }) && !OH.some(function (o) { return o.s < b.e && o.e > b.s; });
      b.match = b.full && b.tk > 0 && b.sys / b.tk > 0.8 && b.sys / b.tk < 1.25;
    });
    return B;
  }
  /**
   * shifts: ca của 1 kênh (gồm cả ca ngày liền kề); sessions: phiên TikTok của kênh; ranges: [{from,to,cut}]; inScope(ngày) => có xét không.
   * Trả về: issues (ca lệch), gaps (phiên không có Host), days (cả đợt live lệch mà không rõ ca nào), sys/tk (tổng GMV hai bên, chỉ tính đợt live đã đủ số), checked, skipped.
   */
  function reconcile(shifts, sessions, ranges, inScope) {
    var X = prep(shifts, ranges), out = { issues: [], gaps: [], days: [], sys: 0, tk: 0, checked: 0, skipped: 0 };
    // ca Host chưa check-out coi như còn làm tới 12 tiếng sau giờ vào, để không báo nhầm phiên đang live
    var OH = shifts.filter(function (r) { return r.open && r.start && /host/i.test(r.position); }).map(function (r) { var s = absDay(r.date) + hm(r.start); return { s: s, e: s + 720 }; });
    var B = blocks(X, OH, sessions, ranges);
    X.forEach(function (x) {
      if (!inScope(x.r.date)) return;
      if (!x.ok) { out.skipped++; return; }
      out.checked++; if (x.d <= 0) return;
      var o = est(x, sessions), ratio = o.exp > 0 ? x.g / o.exp : (x.g > 0 ? 99 : 1), diff = Math.abs(x.g - o.exp), kind = '', sev = 1;
      // Người khác cùng kênh, cùng giờ ghi gần bằng nhau -> nhiều khả năng là đơn dồn thật, nới ngưỡng
      var agree = X.some(function (y) {
        if (y === x || y.d <= 0 || Math.min(x.e, y.e) - Math.max(x.s, y.s) < x.d * 0.6) return false;
        var q = (x.g / x.d) / ((y.g / y.d) || 1e-9); return q > 0.75 && q < 1.33;
      });
      if (o.cov < 15 && (x.d >= 30 || (!o.cap && x.g > 0))) { kind = 'nolive'; sev = 2; }
      else if (x.g > o.cap * 1.15 + 1e6) { kind = 'over'; sev = 2; }
      else if (agree && x.b && x.b.match) kind = ''; // cả đợt khớp TikTok và người làm cùng ghi giống nhau: giờ cao điểm/thấp điểm thật
      else if (diff >= MIN_DIFF && ratio > (agree ? 3 : 2)) kind = 'high';
      else if (diff >= MIN_DIFF && ratio < (agree ? 0.25 : 0.4)) kind = 'low';
      if (!kind && o.cov < x.d * 0.6 && x.d - o.cov >= 60) kind = 'short';
      if (kind) { out.issues.push({ r: x.r, kind: kind, sev: sev, g: x.g, exp: Math.round(o.exp), cap: o.cap, cov: Math.round(o.cov), dur: x.d, ss: o.ss }); if (x.b) x.b.bad = 1; }
    });
    // phiên live không có Host nào chấm công
    var H = X.filter(function (x) { return x.host && x.d > 0; });
    sessions.forEach(function (q) {
      var day = isoOf(q.s); if (!inScope(day)) return;
      var at = q.s, L = H.concat(OH).filter(function (x) { return x.e > q.s && x.s < q.e; }).sort(function (a, b) { return a.s - b.s; });
      var push = function (a, b) { if (b - a >= 45) { out.gaps.push({ day: isoOf(a), s: a, e: b, q: q }); B.forEach(function (k) { if (q.s >= k.s && q.e <= k.e) k.bad = 1; }); } };
      L.forEach(function (x) { if (x.s > at) push(at, x.s); at = Math.max(at, x.e); }); if (at < q.e) push(at, q.e);
    });
    // tổng từng đợt live
    B.forEach(function (b) {
      if (!b.full || !inScope(b.day)) return;
      out.sys += b.sys; out.tk += b.tk;
      if (!b.bad && Math.abs(b.sys - b.tk) >= 5e6 && Math.abs(b.sys - b.tk) > b.tk * 0.25) out.days.push({ day: b.day, s: b.s, e: b.e, sys: Math.round(b.sys), tk: Math.round(b.tk) });
    });
    out.sys = Math.round(out.sys); out.tk = Math.round(out.tk);
    out.issues.sort(function (a, b) { return b.sev - a.sev || Math.abs(b.g - b.exp) - Math.abs(a.g - a.exp); });
    return out;
  }
  /** Độ khớp 0–1 giữa ca của 1 kênh và phiên trong file, dùng để phát hiện tải nhầm file của kênh khác. */
  function fit(shifts, sessions, ranges) {
    var w = 0, t = 0;
    prep(shifts, ranges).forEach(function (x) { if (!x.ok || !x.host || x.d < 30) return; var o = est(x, sessions), r = o.exp > 0 && x.g > 0 ? Math.min(x.g / o.exp, o.exp / x.g) : 0; w += x.d; t += x.d * r * Math.min(1, o.cov / x.d); });
    return w ? t / w : 0;
  }
  root.DoiChieu = { parse: parse, reconcile: reconcile, fit: fit, isoOf: isoOf, clock: clock, absDay: absDay, addDay: addDay, hm: hm, rangeOf: rangeOf };
})(typeof window !== 'undefined' ? window : globalThis);
