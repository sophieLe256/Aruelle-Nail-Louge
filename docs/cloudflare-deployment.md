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

[Cloudflare's GitHub Actions guide](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) · [D1 migration commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/).
