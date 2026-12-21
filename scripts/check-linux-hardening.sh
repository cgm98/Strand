#!/usr/bin/env bash
# Verify the ELF files produced by a Linux build, without running them.
set -euo pipefail
export LC_ALL=C
if (( $# == 0 )); then
  echo "Usage: $0 <ELF file> [...]" >&2
  exit 2
fi

for binary in "$@"; do
  headers=$(readelf --wide --program-headers --dynamic "$binary")
  for flag in 'FLAGS_1.* PIE' 'GNU_STACK .* RW ' 'GNU_RELRO ' 'BIND_NOW'; do
    if ! grep -Eq "$flag" <<<"$headers"; then
      echo "$binary lacks expected ELF flags ($flag)" >&2
      exit 1
    fi
  done
  echo "$binary passed PIE, non-executable stack and full RELRO checks"
done
