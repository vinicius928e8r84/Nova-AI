#!/usr/bin/env bash
pasta="$HOME/nova-release/insumos/mac"
for item in "$@"; do
  [ -e "$pasta/$item" ] || echo "$item"
done
exit 0
