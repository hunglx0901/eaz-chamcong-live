-- Cấu hình thưởng "áp dụng từ tháng": tháng M dùng dòng có thang lớn nhất <= M. Bảng thuong_moc cũ giữ lại làm bản lưu, không còn dùng.
create table chamcong.moc_nv(
  thang text not null, ten text not null, kenh text not null, vai_tro text not null,
  rank_id text not null default '', moc_gmvh numeric not null default 0, moc_nmv numeric not null default 0,
  gmv_toi_thieu numeric not null default 0, gio_muc_tieu numeric not null default 0,
  nguoi text not null default '', luc timestamptz not null default now(), primary key (thang, ten, kenh, vai_tro)); -- kenh='*': mốc khi tính gộp mọi kênh
create table chamcong.rank_thuong(
  id text not null, thang text not null, ten text not null, vai_tro text not null default '', mo_ta text not null default '',
  moc_gmv numeric not null default 0, moc_gmvh numeric not null default 0, gio_muc_tieu numeric not null default 0, moc_diem numeric not null default 0,
  gmv_toi_thieu numeric not null default 0, thu_tu integer not null default 0, an boolean not null default false,
  nguoi text not null default '', luc timestamptz not null default now(), primary key (id, thang));
create table chamcong.gio_dac_biet(
  id text not null, thang text not null, ten text not null, tu text not null, den text not null, cong_gio numeric not null default 1,
  an boolean not null default false, nguoi text not null default '', luc timestamptz not null default now(), primary key (id, thang));
create table chamcong.nv_thuong(
  thang text not null, ten text not null, gop_kenh boolean not null default false, gio_db text not null default '',
  nguoi text not null default '', luc timestamptz not null default now(), primary key (thang, ten));
alter table chamcong.moc_nv enable row level security;
alter table chamcong.rank_thuong enable row level security;
alter table chamcong.gio_dac_biet enable row level security;
alter table chamcong.nv_thuong enable row level security;
insert into chamcong.moc_nv(thang,ten,kenh,vai_tro,moc_gmvh,moc_nmv,gmv_toi_thieu,nguoi)
  select '2000-01', trim(ten), trim(kenh), vai_tro, moc_gmvh, moc_nmv, gmv_toi_thieu, 'chuyen tu thuong_moc' from chamcong.thuong_moc;
-- Dữ liệu khởi tạo 3 khung giờ (6–7h, 23–24h, 0–1h) và 6 rank (Host/Trợ live × S/A/B) đã nạp trực tiếp trên database.
