-- Số phiên live TikTok (tải từ file) để đối chiếu với ca chấm công. Giờ lưu dạng phút tuyệt đối theo giờ VN (phút kể từ 1970-01-01 00:00 giờ VN).
create table if not exists chamcong.phien_live (
  kenh text not null, room_id text not null, bat_dau integer not null, ket_thuc integer not null, gmv numeric not null default 0,
  primary key (kenh, room_id)
);
create index if not exists phien_live_kenh_bd on chamcong.phien_live (kenh, bat_dau);
create table if not exists chamcong.phien_live_file (
  id text primary key, kenh text not null, tu text not null, den text not null, cat_luc integer, so_phien integer not null default 0, nguoi_tai text, tai_luc text
);
alter table chamcong.phien_live enable row level security;
alter table chamcong.phien_live_file enable row level security;
