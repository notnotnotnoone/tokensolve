#!/usr/bin/env bash
# Checks Proof.lean against Statement.lean and writes verdict.json. $@ are the piece names.
# "rejected" means Lean looked and said no. "unchecked" means it never got to say.
set -uo pipefail
work=$(mktemp -d)
say() { jq -nc --arg kind "$1" --arg why "$2" '{main: {ok: false, kind: $kind, why: $why}, pieces: {}}' > verdict.json; exit 0; }
base=$(lake env printenv LEAN_PATH) || say unchecked "Lean didn't start"
export LEAN_PATH="$base:$work"

compile() {
  timeout 25m lean -M 7000 -o "$work/$1.olean" "$1.lean" > "$work/log" 2>&1
  local code=$?
  [ $code -eq 0 ] && return
  if [ $code -eq 1 ] && ! grep -qiE "out of memory|memory limit|excessive memory" "$work/log"; then
    say rejected "$1.lean: $(head -c 3000 "$work/log")"
  fi
  say unchecked "$1.lean ran out of time or memory"
}

# Ways to run programs while compiling, or to skip Lean's core check. A proof needs none of them.
if grep -nE '#eval|run_cmd|run_elab|run_meta|run_tac|by_elab|\binitialize\b|builtin_initialize|implemented_by|@\[extern|skipKernelTC|WithoutChecking|\bIO\.|unsafe' Proof.lean > "$work/log"; then
  say rejected "Proof.lean uses a command that isn't allowed in a proof: $(head -c 500 "$work/log")"
fi

compile Statement
if [ ! -f Proof.lean ]; then
  echo 'import Statement
example : Prop := Dive.Target' > Target.lean
  compile Target
  echo '{"main":{"ok":true},"pieces":{}}' > verdict.json
  exit 0
fi
grep -qE "^import Statement[[:space:]]*$" Proof.lean || say rejected "Proof.lean has to import Statement"
compile Proof
timeout 10m leanchecker Statement Proof > "$work/log" 2>&1 || say rejected "Lean's core refused it: $(head -c 2000 "$work/log")"
timeout 10m lean --run Check.lean verdict.json "$@" > "$work/log" 2>&1 || say unchecked "The checker failed: $(head -c 2000 "$work/log")"
