# Operating Pilates by Anastasia

## Data and backups

Source code is kept in the project GitHub repository. Bookings are stored in D1 and production credentials in Sites.

Each month, export D1 using the database access available to the administrator. Save the export in protected local storage and verify that it opens. Retain the last 12 monthly backups. Keep database exports and `.env.local` out of Git.

To restore a backup, agree the access change, temporarily make the site private and import a verified backup into D1. Check a booking and the delivery log before restoring public access. Verify Sites secrets and register the Telegram webhook again if necessary.

## Troubleshooting scheduled jobs

Open `/admin/settings#automation` for the latest recorded Calendar sync, reminder and retention results. The Calendar, reminder, retention and notification retry workflows use the repository secret `REMINDER_CRON_SECRET` to authenticate against `CRON_SECRET` in Sites. If a run fails before reaching the app, check its GitHub Actions log. For Calendar, inspect the response or admin status even after a successful workflow run. A disabled sync returns HTTP 200 with `skipped: true`, and per-session errors return HTTP 207. Retry Calendar sync from the class page or settings. Retry failed email or Telegram deliveries from the delivery log. To rerun retention cleanup, use the **Remove expired booking data** workflow.

## Notification delivery

Public schedule and configuration requests leave the outbox untouched. Booking through the site or Telegram, administrator cancellation of a booking or class, and manual reminders enqueue notifications in D1 and attempt delivery of the entries created by the action. Scheduled reminder runs also attempt only the reminders they just enqueued. A temporary provider failure leaves the booking or cancellation saved and the notification queued with its next eligible attempt time.

**Retry queued notifications** is scheduled every five minutes. GitHub Actions may start individual runs late. The workflow sends an authenticated POST to `/api/cron/outbox` (override the URL with the repository variable `OUTBOX_ENDPOINT_URL`). Sites checks the bearer secret before processing any entries and retries only due entries (`next_attempt_at <= now`). The workflow runs independently of reminder jobs and site traffic. Administrators can still retry failed deliveries from the delivery log.

## Personal data

The weekly cleanup deletes bookings and outbox entries created more than 365 days ago, class sessions dated before the cutoff date, and booking rate-limit entries last updated more than two days ago. For early deletion, verify the request came from the participant's booking email. Check for active upcoming bookings and agree on cancellation with the participant before deletion.

## Fast-forward PR merges

1. Update local `main`, create a story branch from it, push the reviewed changes to GitHub and open a PR against `main`.
2. Review the diff and copy the full SHA of the PR head commit. The repository owner confirms review of that revision by manually starting the workflow.
3. Open **Actions → FF Merge → Run workflow**, select `main` and enter the PR number and reviewed SHA.
4. Check the workflow summary to confirm that the new `main` SHA matches the reviewed PR SHA. The workflow runs `npm test` and `npm run lint` on that commit and updates the branch using the GitHub App. If `main` has advanced and a fast-forward is impossible, obtain approval before rebasing a published branch. Review the updated SHA before retrying.

Configure the repository variable `FF_MERGE_APP_CLIENT_ID` and secret `FF_MERGE_APP_PRIVATE_KEY`. Only the merge job needs the private key. Use **FF Merge** to preserve commit SHAs. Repository settings may permit other update methods.

Review and install changes to `.github/workflows/` separately. Updating workflow files through a GitHub App can require the additional **Workflows: write** permission.
