#!/usr/bin/env bash
# Redoes the extraction of src/libs/indexer from a pubky-app checkout at a given commit, and replays this repo's
# packaging commits (everything after the extracted-base tag) on top of it, into a NEW directory.
# The app checkout is only read: it is cloned, never touched.
#
#   scripts/sync-from-app.sh <app-checkout> <app-commit-or-ref> <output-dir>
#
# Needs git-filter-repo. A conflict in the replay stops the script inside <output-dir>; resolve it and run
# "git cherry-pick --continue". Meant for the days before the app folder is frozen, not for keeping two copies in step.
set -euo pipefail

app=${1:?app checkout}
ref=${2:?app commit or ref}
out=${3:?output directory (must not exist)}
here=$(cd "$(dirname "$0")/.." && pwd)

[ ! -e "$out" ] || { echo "$out exists" >&2; exit 1; }
git -C "$here" rev-parse --verify -q extracted-base >/dev/null || { echo "no extracted-base tag here" >&2; exit 1; }
commit=$(git -C "$app" rev-parse --verify "$ref^{commit}")

git clone --no-local --quiet "$app" "$out"
cd "$out"
git checkout --quiet "$commit"
git filter-repo --force --quiet --subdirectory-filter src/libs/indexer
git checkout --quiet -B main
git config user.name "$(git -C "$here" config user.name)"
git config user.email "$(git -C "$here" config user.email)"
git config commit.gpgsign false
git tag extracted-base

git fetch --quiet "$here" 'refs/tags/extracted-base:refs/tags/old-extracted-base' 'refs/heads/main:refs/heads/old-main'
git cherry-pick old-extracted-base..old-main
git tag -d old-extracted-base >/dev/null
git branch -D old-main >/dev/null
echo "extracted $commit into $out"
