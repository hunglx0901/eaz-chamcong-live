-- Trạng thái xử lý + ghi chú cho từng cảnh báo ở tab Cảnh báo.
-- khoa: <loại>:<mã ca> hoặc <loại>:<mã ca>|<mã ca> hoặc <loại>:<kênh>:<phút bắt đầu>. dau_vet: số liệu ca lúc đánh dấu; ca bị sửa sau đó thì cảnh báo tự mở lại.
create table if not exists chamcong.canh_bao_xu_ly (
  khoa text primary key, kenh text not null default '', xong boolean not null default false, ghi_chu text not null default '', dau_vet text not null default '',
  nguoi_xu_ly text not null default '', luc_xu_ly text not null default '', nguoi_sua text not null default '', luc_sua text not null default ''
);
alter table chamcong.canh_bao_xu_ly enable row level security;
