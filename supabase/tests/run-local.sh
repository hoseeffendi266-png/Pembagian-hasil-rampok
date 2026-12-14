#!/bin/bash
# Uji SQL role/RLS di Postgres lokal (BUKAN di Supabase produksi). Butuh PostgreSQL + akses superuser.
# Pakai:  PGUSER=postgres ./supabase/tests/run-local.sh
set -e
D="$(cd "$(dirname "$0")" && pwd)"; S="$D/.."
psql -q -c 'drop database if exists rampokan_test' -c 'create database rampokan_test'
for f in "$D/mock.sql" "$S/schema.sql" "$S/treasury.sql" "$S/roles.sql"; do psql -d rampokan_test -q -v ON_ERROR_STOP=1 -f "$f" >/dev/null; done
psql -d rampokan_test -f "$D/roles_test.sql" 2>&1 | grep -E "PASS|FAIL|ERROR|=====" | sed 's/psql:[^ ]* //; s/^NOTICE:  //'
