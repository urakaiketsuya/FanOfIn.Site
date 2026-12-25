#!/usr/bin/env bash
set -euo pipefail
if [[ $(git rev-list --count origin/main..HEAD) == 0 ]]; then
  echo "No refresh changes to publish"
  exit 0
fi
branch="automation/refresh-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
sha=$(git rev-parse HEAD)
git push origin "HEAD:refs/heads/$branch"
pr=$(gh pr create --base main --head "$branch" --title "$(git log -1 --format=%s)" \
  --body "Scheduled refresh from $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID")
echo "$pr"

# GITHUB_TOKEN events don't reliably start downstream workflows. Dispatch
# Release checks on this exact branch, then let main's rules enforce verify.
gh workflow run release-check.yml --ref "$branch"
for ((i=0; i<90; i++)); do
  result=$(gh run list --workflow release-check.yml --event workflow_dispatch \
    --branch "$branch" --commit "$sha" --limit 1 --json conclusion --jq '.[0].conclusion // ""')
  case "$result" in
    success) break ;;
    "") sleep 30 ;;
    *) echo "Release checks for $pr ended with $result" >&2; exit 1 ;;
  esac
done
if [[ "$result" != success ]]; then
  echo "Timed out waiting for Release checks on $pr" >&2
  exit 1
fi
gh pr merge "$pr" --merge --match-head-commit "$sha"
gh workflow run deploy.yml --ref main
