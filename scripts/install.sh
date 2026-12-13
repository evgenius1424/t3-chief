#!/usr/bin/env bash
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
DESTS=("$HOME/.claude/skills" "$HOME/.agents/skills")
MODE="copy"

main() {
  [[ "${1:-}" == "--link" ]] && MODE="link"
  for dest in "${DESTS[@]}"; do
    mkdir -p "$dest"
    for src in "$REPO"/skills/*/; do
      install_skill "${src%/}" "$dest"
    done
  done
}

install_skill() {
  local src="$1" dest="$2"
  local name target
  name="$(basename "$src")"
  target="$dest/$name"

  if [[ -e "$target" && ! -L "$target" ]]; then
    local backup="$target.bak.$(date +%s)"
    mv "$target" "$backup"
    echo "backed up $target -> $backup"
  fi
  rm -f "$target"

  if [[ "$MODE" == "link" ]]; then
    ln -s "$src" "$target"
  else
    cp -R "$src" "$target"
  fi
  echo "$MODE $name -> $target"
}

main "$@"
