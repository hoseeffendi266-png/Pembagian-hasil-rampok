#!/bin/bash
# Uji SQL role, RLS, dan reset di Postgres lokal (BUKAN di Supabase produksi). Butuh PostgreSQL + akses superuser.
# Pakai:  PGUSER=postgres ./supabase/tests/run-local.sh
D="$(cd "$(dirname "$0")" && pwd)"; S="$D/.."
psql -q -c 'drop database if exists rampokan_test' -c 'create database rampokan_test' 2>&1 | grep -v NOTICE
for f in "$D/mock.sql" "$S/schema.sql" "$S/treasury.sql" "$S/roles.sql" "$S/reset.sql"; do psql -d rampokan_test -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null || { echo "gagal memuat $f"; exit 1; }; done
for t in roles_test reset_test; do psql -d rampokan_test -f "$D/$t.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|=====" | sed 's/psql:[^ ]* //; s/^NOTICE:  //'; done | tee /tmp/rampokan-sqltest.txt
echo "LULUS: $(grep -c PASS /tmp/rampokan-sqltest.txt)  GAGAL: $(grep -cE 'FAIL|ERROR' /tmp/rampokan-sqltest.txt)"
