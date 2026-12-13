#!/usr/bin/env bash
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
MARKER=".t3-chief-install"
DESTS=("${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}" "${AGENTS_SKILLS_DIR:-$HOME/.agents/skills}")

main() {
  local mode="copy"
  case "${1:-}" in
    --link) mode="link" ;;
    --uninstall) mode="uninstall" ;;
    "") ;;
    *) echo "usage: install.sh [--link | --uninstall]" >&2; exit 2 ;;
  esac

  for dest in "${DESTS[@]}"; do
    [[ "$mode" == "uninstall" ]] || mkdir -p "$dest"
    for src in "$REPO"/skills/*/; do
      src="${src%/}"
      [[ -f "$src/SKILL.md" ]] || continue
      "${mode}_skill" "$src" "$dest/$(basename "$src")"
    done
  done
}

copy_skill() {
  local src="$1" target="$2" staged
  make_room "$target"
  staged="$(mktemp -d "$(dirname "$target")/.$(basename "$target").XXXXXX")"
  cp -R "$src/." "$staged/"
  echo "$REPO" > "$staged/$MARKER"
  rm -rf "$target"
  mv "$staged" "$target"
  echo "copied $(basename "$src") -> $target"
}

link_skill() {
  local src="$1" target="$2"
  make_room "$target"
  rm -rf "$target"
  ln -s "$src" "$target"
  echo "linked $(basename "$src") -> $target"
}

uninstall_skill() {
  local target="$2"
  [[ -e "$target" || -L "$target" ]] || return 0
  if owned "$target"; then
    rm -rf "$target"
    echo "removed $target"
  else
    echo "left $target: not installed from $REPO"
  fi
}

make_room() {
  local target="$1"
  [[ -e "$target" || -L "$target" ]] || return 0
  owned "$target" && return 0
  local backup
  backup="$(mktemp -u "$target.bak.XXXXXX")"
  mv "$target" "$backup"
  echo "backed up $target -> $backup"
}

owned() {
  local target="$1"
  if [[ -L "$target" ]]; then
    [[ "$(readlink "$target")" == "$REPO/skills/"* ]]
  else
    [[ -f "$target/$MARKER" && "$(cat "$target/$MARKER")" == "$REPO" ]]
  fi
}

main "$@"
