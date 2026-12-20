#!/bin/bash
# Serangan paralel: 60 tebakan serentak ke SATU akun harus mendapat tepat 5 kesempatan (bukan 60).
# Pakai: su postgres -c ./supabase/tests/pin_concurrency.sh   (butuh Postgres lokal; BUKAN untuk Supabase produksi)
D="$(cd "$(dirname "$0")" && pwd)"; S="$D/.."
DB=rampokan_pin_race
psql -q -c "drop database if exists $DB" -c "create database $DB" 2>&1 | grep -v NOTICE
for f in mock schema treasury roles tasks vault payout reset pin; do
  p="$S/$f.sql"; [ "$f" = mock ] && p="$D/mock.sql"
  psql -d $DB -q -v ON_ERROR_STOP=1 -f "$p" >/dev/null || { echo "gagal memuat $p"; exit 1; }
done
psql -d $DB -q <<'SQL' >/dev/null
insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values('00000000-0000-0000-0000-0000000000b1','b1@gmail.com','{"name":"Korban"}','{"pin_registration":true}');
update profiles set role='member',status='active';
select pin_set('00000000-0000-0000-0000-0000000000b1','s1$x$y','uji') from (select set_config('request.jwt.claim.role','service_role',false)) a;
SQL
seq 1 60 | xargs -P 60 -I{} psql -d $DB -q -At -c "set role service_role; set request.jwt.claim.role='service_role'; select pin_attempt_begin('00000000-0000-0000-0000-0000000000b1','10.0.0.'||({} % 250),'login')->>'allowed'" > /tmp/pin-race.txt 2>&1
ok=$(grep -c '^true$' /tmp/pin-race.txt); no=$(grep -c '^false$' /tmp/pin-race.txt)
echo "diizinkan=$ok ditolak=$no"
if [ "$ok" = "5" ] && [ "$no" = "55" ]; then echo "PASS  tebakan paralel dibatasi tepat 5 kesempatan"; else echo "FAIL  seharusnya 5 diizinkan dan 55 ditolak"; fi
