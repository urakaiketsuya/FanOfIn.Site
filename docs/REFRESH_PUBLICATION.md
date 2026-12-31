# Scheduled refresh publication

The daily tournament and simulator workflows share the data-refresh concurrency group.
The tournament job runs the independent build audit before committing data. Integrity
errors fail the job. Review warnings remain in the Actions summary and audit JSON.

## Required PR identity

For unattended publication, configure the Actions secret `REFRESH_PR_TOKEN` with
a fine-grained token limited to this repository and Pull requests (read and write).
Use a dedicated identity without a ruleset bypass. Rotate the secret before expiry.
Only the PR creation command uses it. The built-in workflow token pushes the generated
branch, reads checks, requests a normal merge and dispatches Pages.

Without this secret, GitHub holds the bot-created PR workflow for approval. A maintainer
must inspect the generated data diff and approve the Release workflow in the PR within
45 minutes. A manually dispatched Release run cannot satisfy the required PR check.
See [GitHub workflow triggering](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)
and [required check eligibility](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks).

## Verification

Run the daily workflow on main using its manual trigger to exercise the scheduled
path. Check the audit summary and follow the generated PR link. The publisher
requires a successful Release checks job named `verify`, completed checks and a
clean merge state for the exact generated head. Empty checks, conflicts and changed
heads cannot publish. Leave a failed PR open for inspection and regenerate from
current main after resolving the cause.

A built-in token merge does not trigger the normal push deployment. The publisher
dispatches Pages on main, waits for the run including live smoke tests and checks
that it deployed the merge SHA. Release and live checks require the audit to
match the taxonomy timestamp. The daily API publication depends on successful
completion of this process.
