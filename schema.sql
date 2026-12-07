-- Kolom awal trial (kalau belum ada)
alter table clients add column if not exists trial_start timestamptz;
update clients set trial_start = created_at
where trial_start is null and status = 'trial';

-- Tabel pemakaian sinyal harian (kuota terpotong hanya saat trigger)
create table if not exists signal_usage (
email text not null,
day date not null default current_date,
count int not null default 0,
primary key (email, day)
);
