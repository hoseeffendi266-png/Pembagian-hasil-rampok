#!/bin/bash
# Uji balapan (beberapa sesi bersamaan) untuk saldo pribadi. Jalankan SETELAH run-local.sh (memakai database rampokan_payout_test).
# Pakai:  PGUSER=postgres ./supabase/tests/concurrency.sh
DB=rampokan_payout_test
OWNER=00000000-0000-0000-0000-000000000001; TRE=00000000-0000-0000-0000-000000000003; MARIO=00000000-0000-0000-0000-000000000004
fail=0
as() { # as <uuid> <sql>  -> exit code 0 bila berhasil
  psql -d $DB -X -q -t -A -v ON_ERROR_STOP=1 -c "set role authenticated; set request.jwt.claim.sub='$1'; $2" >/dev/null 2>&1; }
su_q() { psql -d $DB -X -q -t -A -c "$1"; }
check() { if [ "$2" == "$3" ]; then echo "PASS  $1 (=$2)"; else echo "FAIL  $1 -> dapat $2, harusnya $3"; fail=1; fi; }
burst() { # burst <n> <uuid> <sql-template with @ID@ replaced by uuid or fixed> -> jumlah sukses
  local n=$1 who=$2 sql=$3 fixed=$4 pids=() ok=0 tmp; tmp=$(mktemp -d)
  for i in $(seq 1 $n); do
    id=${fixed:-$(cat /proc/sys/kernel/random/uuid)}
    ( as "$who" "${sql//@ID@/$id}" && touch "$tmp/ok$i" ) & pids+=($!)
  done
  wait "${pids[@]}"; ok=$(ls "$tmp" | wc -l); rm -rf "$tmp"; echo $ok; }

echo "===== K. Balapan: sesi bersamaan tidak bisa membuat saldo minus atau pembayaran ganda"
as $OWNER "select pb_correct('$MARIO',100000,'saldo awal uji balapan')" || { echo "FAIL setup"; exit 1; }
for i in 1 2 3; do as $MARIO "select wd_request(gen_random_uuid(),60000,'operasional','uji $i')"; done
check "K1 tiga permintaan 60.000 masuk (saldo 100.000, pending belum mencadangkan)" "$(su_q "select count(*) from withdrawal_requests where user_id='$MARIO' and status='pending'")" 3
# tiga approve bersamaan: hanya satu yang boleh (60.000 x 2 > 100.000)
ids=($(su_q "select id from withdrawal_requests where user_id='$MARIO' and status='pending' order by created_at"))
pids=(); tmp=$(mktemp -d)
for i in 0 1 2; do ( as $TRE "select wd_approve('${ids[$i]}')" && touch $tmp/ok$i ) & pids+=($!); done; wait "${pids[@]}"
check "K2 tepat satu approve berhasil dari tiga yang bersamaan" "$(ls $tmp | wc -l)" 1; rm -rf $tmp
check "K3 cadangan 60000, saldo 100000" "$(su_q "select reserved||'/'||balance from personal_balance_accounts where user_id='$MARIO'")" "60000/100000"
approved=$(su_q "select id from withdrawal_requests where user_id='$MARIO' and status='approved'")
pids=(); tmp=$(mktemp -d)
for i in 1 2 3 4 5 6; do ( as $TRE "select wd_pay('$approved',true)" && touch $tmp/ok$i ) & pids+=($!); done; wait "${pids[@]}"
check "K4 tepat satu mark-as-paid berhasil dari enam yang bersamaan" "$(ls $tmp | wc -l)" 1; rm -rf $tmp
check "K5 saldo berkurang sekali (100000-60000), cadangan 0" "$(su_q "select balance||'/'||reserved from personal_balance_accounts where user_id='$MARIO'")" "40000/0"
check "K6 satu baris ledger untuk withdrawal itu" "$(su_q "select count(*) from personal_balance_ledger where kind='penarikan' and ref_id='$approved'")" 1
# delapan pembayaran mingguan 15.000 dengan ID berbeda: maksimal dua yang muat di saldo 40.000
WEEK=$(su_q "select wp_week_start(now())")
ok=$(burst 8 $TRE "select wp_pay('@ID@','$WEEK','$MARIO',15000,true)")
check "K7 hanya dua dari delapan pembayaran mingguan bersamaan yang muat" "$ok" 2
check "K8 saldo 10000, tidak minus" "$(su_q "select balance from personal_balance_accounts where user_id='$MARIO'")" 10000
same=$(cat /proc/sys/kernel/random/uuid)
ok=$(burst 6 $TRE "select wp_pay('@ID@','$WEEK','$MARIO',5000,true)" $same)
check "K9 ID pembayaran yang sama dikirim enam kali bersamaan: hanya sekali" "$ok" 1
check "K10 saldo 5000" "$(su_q "select balance from personal_balance_accounts where user_id='$MARIO'")" 5000
check "K11 invarian saldo = jumlah ledger" "$(su_q "select count(*) from personal_balance_accounts a where a.balance<>coalesce((select sum(l.amount) from personal_balance_ledger l where l.user_id=a.user_id),0) or a.balance<0 or a.reserved<0 or a.reserved>a.balance")" 0
exit $fail
