#!/usr/bin/env bash
# Run only after committing generated data in a disposable Actions checkout.
set -euo pipefail
if [[ $(git rev-list --count origin/main..HEAD) == 0 ]]; then
  echo "No refresh changes to publish"
  exit 0
fi
if ! git diff --quiet origin/main...HEAD -- . ':!data/'; then
  echo "Refusing to publish changes outside data/" >&2
  exit 1
fi
branch="automation/refresh-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
sha=$(git rev-parse HEAD)
git push origin "HEAD:refs/heads/$branch"
if [[ -z "${REFRESH_PR_TOKEN:-}" ]]; then
  echo "::warning::REFRESH_PR_TOKEN is unset. A maintainer must approve the PR workflow run before the verification timeout."
fi
pr=$(GH_TOKEN="${REFRESH_PR_TOKEN:-$GH_TOKEN}" gh pr create --base main --head "$branch" --title "$(git log -1 --format=%s)" \
  --body "Scheduled refresh from $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID")
unset REFRESH_PR_TOKEN
echo "$pr"

# Only checks on the PR count. workflow_dispatch runs never satisfy verify.
# Watch the exact head and let GitHub enforce all rules again at merge time.
for ((i=0; i<90; i++)); do
  state=$(gh pr view "$pr" --json headRefOid,state,mergeStateStatus,statusCheckRollup)
  if ! jq -e --arg sha "$sha" '.state=="OPEN" and .headRefOid==$sha' <<<"$state" >/dev/null; then
    echo "Refresh PR closed or head changed: $pr" >&2
    exit 1
  fi
  if jq -e '.mergeStateStatus=="DIRTY" or any(.statusCheckRollup[];
    (.state=="FAILURE" or .state=="ERROR") or
    (.status=="COMPLETED" and (.conclusion!="SUCCESS" and .conclusion!="NEUTRAL" and .conclusion!="SKIPPED")))' <<<"$state" >/dev/null; then
    echo "Conflicting refresh or failed check on $pr" >&2
    exit 1
  fi
  if jq -e '.mergeStateStatus=="CLEAN" and
    any(.statusCheckRollup[]; .workflowName=="Release checks" and .name=="verify" and .conclusion=="SUCCESS") and
    all(.statusCheckRollup[]; .state=="SUCCESS" or .status=="COMPLETED")' <<<"$state" >/dev/null; then
    break
  fi
  sleep 30
done
if (( i == 90 )); then
  echo "Timed out waiting for PR verification on $pr. Check workflow approvals and branch rules." >&2
  exit 1
fi
gh pr merge "$pr" --merge --match-head-commit "$sha"
merged=$(gh pr view "$pr" --json state,mergeCommit --jq 'select(.state=="MERGED") | .mergeCommit.oid')
[[ "$merged" =~ ^[a-f0-9]{40}$ ]] || { echo "Merge not confirmed for $pr" >&2; exit 1; }

# A GITHUB_TOKEN merge does not fire the Pages push trigger. Wait for this
# dispatch, including the deployed revision check, before publishing the API.
run=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/deploy.yml/dispatches" \
  -H 'X-GitHub-Api-Version: 2026-03-10' -f ref=main --jq '.workflow_run_id')
[[ "$run" =~ ^[0-9]+$ ]] || { echo "Missing deployment run ID" >&2; exit 1; }
echo "Deployment $GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$run for $merged"
gh run watch "$run" --interval 30 --exit-status
[[ $(gh run view "$run" --json headSha --jq '.headSha') == "$merged" ]] || {
  echo "Deployment revision differs from $merged" >&2
  exit 1
}
