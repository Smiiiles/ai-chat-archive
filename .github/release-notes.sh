#!/usr/bin/env bash
# Usage: .github/release-notes.sh 2.5.2 > notes.md
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$1
CHANGES=$(awk -v v="## $VERSION" '$0==v{f=1;next} /^## /{f=0} f' CHANGELOG.md | sed '/./,$!d' | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}')
if [ -z "$CHANGES" ]; then
  echo "::error::CHANGELOG.md has no '## $VERSION' section" >&2
  exit 1
fi
shopt -u patsub_replacement 2>/dev/null || true
notes=$(<.github/release-notes.md)
notes=${notes//'$VERSION'/$VERSION}
printf '%s\n' "${notes//'$CHANGES'/$CHANGES}"
