#!/bin/bash
# Uji SQL role/RLS di Postgres lokal (BUKAN di Supabase produksi). Butuh PostgreSQL + akses superuser.
# Pakai:  PGUSER=postgres ./supabase/tests/run-local.sh
set -e
D="$(cd "$(dirname "$0")" && pwd)"; S="$D/.."
psql -q -c 'drop database if exists rampokan_test' -c 'create database rampokan_test'
for f in "$D/mock.sql" "$S/schema.sql" "$S/treasury.sql" "$S/roles.sql" "$S/payout.sql"; do psql -d rampokan_test -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
psql -d rampokan_test -f "$D/roles_test.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|=====" | sed 's/psql:[^ ]* //; s/^NOTICE:  //'
echo "===== Tes withdrawal & weekly payout (payout_test.sql)"
psql -q -c 'drop database if exists rampokan_payout_test' -c 'create database rampokan_payout_test'
for f in "$D/mock.sql" "$S/schema.sql" "$S/treasury.sql" "$S/roles.sql" "$S/payout.sql"; do psql -d rampokan_payout_test -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>&1; done
psql -d rampokan_payout_test -f "$D/payout_test.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|=====" | sed 's/psql:[^ ]* //; s/^NOTICE:  //'
echo "===== Tes reset data operasional (reset_test.sql)"
psql -q -c 'drop database if exists rampokan_reset_test' -c 'create database rampokan_reset_test'
for f in "$D/mock.sql" "$S/schema.sql" "$S/treasury.sql" "$S/roles.sql" "$S/tasks.sql" "$S/vault.sql" "$S/payout.sql" "$S/reset.sql" "$S/pin.sql"; do psql -d rampokan_reset_test -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
psql -d rampokan_reset_test -f "$D/reset_test.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|=====" | sed 's/psql:[^ ]* //; s/^NOTICE:  //'
echo "===== Tes role Owner/Admin/Member + migrasi (admin_test.sql)"
psql -q -c 'drop database if exists rampokan_admin_test' -c 'create database rampokan_admin_test'
for f in "$D/mock.sql" "$S/schema.sql" "$S/treasury.sql" "$S/roles.sql" "$S/tasks.sql" "$S/vault.sql" "$S/payout.sql" "$S/reset.sql" "$S/pin.sql"; do psql -d rampokan_admin_test -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
psql -d rampokan_admin_test -f "$D/admin_test.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|=====" | sed 's/psql:[^ ]* //; s/^NOTICE:  //'
echo "===== Tes login username + PIN (pin_test.sql)"
psql -q -c 'drop database if exists rampokan_pin_test' -c 'create database rampokan_pin_test'
for f in "$D/mock.sql" "$S/schema.sql" "$S/treasury.sql" "$S/roles.sql" "$S/tasks.sql" "$S/vault.sql" "$S/payout.sql" "$S/reset.sql" "$S/pin.sql"; do psql -d rampokan_pin_test -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
psql -d rampokan_pin_test -f "$D/pin_test.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|=====" | sed 's/psql:[^ ]* //; s/^NOTICE:  //'
