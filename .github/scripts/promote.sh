#!/usr/bin/env bash
# Moves `main` and `develop` without ever creating a merge commit (KO-021).
#
#   promote.sh promote [commit]   fast-forward main to a develop commit (default: develop's head)
#   promote.sh sync-develop       put develop back on top of main after the release pull request is merged
#
# Expects a clone with full history and push rights on `origin` (see .github/workflows/promote.yml).
set -euo pipefail

fail() {
  echo "::error::$*" >&2
  exit 1
}

fetch() {
  git fetch --no-tags --prune origin '+refs/heads/main:refs/remotes/origin/main' \
    '+refs/heads/develop:refs/remotes/origin/develop'
}

promote() {
  local target="${1:-}"
  [ -n "$target" ] || target="origin/develop"
  fetch
  local commit main
  commit="$(git rev-parse --verify --quiet "${target}^{commit}")" || fail "Unknown commit: $target"
  main="$(git rev-parse origin/main)"
  git merge-base --is-ancestor "$commit" origin/develop || fail "$commit is not on develop: only develop is promoted."
  if [ "$commit" = "$main" ]; then
    echo "main is already at $commit: nothing to promote."
    return 0
  fi
  git merge-base --is-ancestor "$main" "$commit" ||
    fail "main ($main) is not an ancestor of $commit, so it cannot fast-forward. Pick a newer develop commit, or run the sync-develop mode first."
  # GitHub's "Rebase and merge" rewrites commit ids, so a develop -> main pull request would split the two
  # histories: main only moves by fast-forward.
  git checkout --quiet --detach "$main"
  git merge --ff-only "$commit" || fail "git merge --ff-only $commit failed: main was not moved."
  # A fast-forward push: refused by the remote if main moved in the meantime.
  git push origin "HEAD:refs/heads/main"
  echo "main fast-forwarded from $main to $commit."
}

sync_develop() {
  fetch
  local main develop base
  main="$(git rev-parse origin/main)"
  develop="$(git rev-parse origin/develop)"
  if git merge-base --is-ancestor "$main" "$develop"; then
    echo "develop already contains main ($main): nothing to do."
    return 0
  fi
  if git merge-base --is-ancestor "$develop" "$main"; then
    # develop has not moved since the promotion: fast-forward it to main.
    git push origin "$main:refs/heads/develop"
    echo "develop fast-forwarded from $develop to $main."
    return 0
  fi
  # develop moved after the promotion: replay its new commits on top of main.
  base="$(git merge-base "$main" "$develop")"
  git checkout --quiet -B develop "$develop"
  if ! git rebase --onto "$main" "$base" develop; then
    git rebase --abort || true
    fail "Rebasing develop onto main conflicts: rebase it by hand (git rebase --onto origin/main $base develop)."
  fi
  if [ -n "$(git rev-list --merges "$main..develop")" ]; then
    fail "The rebased develop contains merge commits: refusing to push."
  fi
  # Only overwrite develop if it still points where we read it.
  git push --force-with-lease="refs/heads/develop:$develop" origin "develop:refs/heads/develop"
  echo "develop rebased onto main: $develop -> $(git rev-parse develop)."
}

case "${1:-}" in
  promote) promote "${2:-}" ;;
  sync-develop) sync_develop ;;
  *) fail "Usage: $0 promote [commit] | sync-develop" ;;
esac
