#!/bin/sh
# Copies lean/ to the private checker repo. Run it after changing the checker.
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
gh repo clone "${1:-notnotnotnoone/math-harness-lean}" "$work" -- -q
cd "$work"
git config core.autocrlf false
git rm -rqf .
cp -r "$here/lean/." .
git add -A
git diff --cached --quiet || { git commit -qm "Update the checker"; git push -q; }
