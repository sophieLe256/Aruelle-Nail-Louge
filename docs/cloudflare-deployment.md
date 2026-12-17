# Deploy Aurelle to Cloudflare Workers

CI builds the app and rehearses D1 migrations in a fresh local database. Do the first remote deployment to Preview before Production.

1. In Cloudflare, enable the Workers subdomain if using a workers.dev URL. Create two **new, separate** D1 databases and choose distinct Worker names, for example `aurelle-preview` and `aurelle-production`. Do not point either environment at a database initialized with raw SQL until its backup and migration baseline have been reviewed.
2. In GitHub **Settings → Environments**, create `preview` and `production`. Restrict deployments to `main` and require a production reviewer where available. Create scoped Cloudflare tokens with permission to edit Workers scripts and D1 in the intended account. Do not paste tokens in chat or commit them.
3. Configure each GitHub environment:

   | Kind | Name | Value |
   | --- | --- | --- |
   | Secret | `CLOUDFLARE_API_TOKEN` | Scoped deploy token |
   | Variable | `CLOUDFLARE_ACCOUNT_ID` | Target Cloudflare account ID |
   | Variable | `CF_WORKER_NAME` | Distinct Worker name |
   | Variable | `CF_D1_NAME` | D1 database name |
   | Variable | `CF_D1_ID` | D1 database UUID |
   | Variable | `AURELLE_BASE_URL` | Public HTTPS origin for health checks, without a path |

4. Run **Actions → Deploy Aurelle Worker → Run workflow**, branch `main`, target `preview`. Submit one synthetic booking **in preview only**. Check that its private manage link works, then reschedule and cancel. When it passes, run the workflow with target `production`.
5. After successful production verification, optionally set repository Actions variable `ENABLE_PRODUCTION_DEPLOY=true`. Successful push CI on `main` will then trigger production deploy. Do not run a second deployment system against the same Worker.

The workflow builds and dry-runs the Worker, applies pending SQL files from `drizzle/` with Wrangler tracking, deploys, and checks the exact release SHA, D1 booking schema, home, booking and appointment management pages. Automated checks do not create, read, or change customer bookings.

If a migration fails, the deploy stops. Keep migrations backward-compatible: rolling back Worker code does not roll back D1. Do not reset a database to fix a failed health check.

## Test appointment-request emails on Preview

1. Create a **Sending access** API key in [Resend](https://resend.com/api-keys). This preview uses `onboarding@resend.dev`, which can only email the address associated with your Resend account. You do not need to buy or verify a domain for this test.
2. In **Cloudflare → Workers & Pages → aurelle-preview → Settings → Variables and Secrets**, add two **Secret** bindings: `RESEND_API_KEY` (the API key) and `BOOKING_EMAIL_TEST_RECIPIENT` (the exact email address associated with your Resend account). Keep the key out of GitHub, source code, and screenshots.
3. Deploy `main` to **preview** using GitHub Actions. The workflow supplies the trusted public origin for the email link. It does not enable this integration for production.
4. Make a **new** preview booking using synthetic appointment details and the allowed email. Look for **Appointment request received** in the inbox or spam folder. Open the private link and verify it shows that appointment as requested. Previous bookings do not send retroactive receipts.

Bookings still save if the email is disabled, rejected, or times out; the success message still provides the private manage link. For rejected sends, check Resend activity and Worker logs (the application logs only the provider status, not guest details or links). A receipt is not a salon approval.

## Enable staff approvals on Preview

1. Generate a random access key on your own computer with `openssl rand -hex 32`. Store it privately. In the active runtime settings (**Production** tab) of the **aurelle-preview** Worker, store it as a Cloudflare Secret named `AURELLE_ADMIN_KEY`. Do not reuse the Resend or Cloudflare API key.
2. Run the deployment workflow targeting `preview` so it applies migration `0002_admin_confirmation_link.sql`. Confirm the Secret is present on the active Worker. Without a valid key, the staff APIs do not expose bookings.
3. Open `/admin` on the preview Worker and enter the access key. Confirm a new synthetic request used with the configured Resend test inbox. Check the resulting **Appointment confirmed** email, its private link, and that the original receipt link still works. Reload the admin page to verify the saved status.
4. Requests that are cancelled, in the past, or edited since the staff member opened the list cannot be confirmed from that snapshot. Repeating a confirmed approval does not send twice. The approval stays saved even if the email attempt fails. Third-party recipients and delivery retries are not enabled. Rotating the admin key invalidates staff sessions, not customer links.

### Using the booking desk

- **Calendar** shows day/week totals; select a day to see its bookings in time order and their current visit statuses.
- **By technician** groups that day’s appointments by staff member. Choose a service to see eligible start times; unassigned bookings reserve capacity without appearing under a named technician. The open starts are choices, not the number of additional appointments you can book simultaneously.
- **Phone booking** saves a confirmed appointment with a technician and a phone number. An email is optional; in preview, only the configured Resend test inbox can receive a confirmation. If no email is sent, give the guest the appointment time and its reference over the phone.
- **Reschedule** moves an upcoming appointment without changing its technician, reference, or confirmation status. **Cancel** removes it from the active calendar and releases its time. Staff and guest changes attempt an email after saving, only to the configured Resend preview test inbox. A failed or skipped email does not undo the change. The original guest manage link is unchanged. There are no automatic retries.
- On the appointment day, staff can move a confirmed visit through **Check in → Start service → Complete**. A confirmed visit can be marked **No-show** once its original start time has arrived. Completed and no-show visits remain visible in the calendar. These actions do not send email.

### Preview appointment reminders

The preview deployment installs a Worker Cron Trigger every 15 minutes. It only sends to the configured Resend test inbox, for confirmed visits 23–24 hours away in the salon's Chicago time zone. A failed attempt can be retried within that window; provider acceptance is recorded in D1 per appointment date and time. Cancelled or moved slots are re-checked before sending. An email already handed to the provider cannot be recalled.

After the preview deploy, create a confirmed test appointment with the configured test email approximately 24 hours in advance. Look for **Appointment reminder** in the test inbox and Resend Logs. Cancel or move separate test visits before they reach the window to check that their old slots don't send. Production and local deploy configurations don't install the reminder cron.

[Cloudflare's GitHub Actions guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) · [D1 migration commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/).
