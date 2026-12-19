# GoVehicle Cloudflare staging deployment

This workflow deploys only an isolated staging Worker named `govehicle-api-staging` and a separately provisioned D1 database named `govehicle-staging`. It never deploys the production Worker or changes Firebase data.

## Required GitHub environment

Create a GitHub environment named `cloudflare-staging` and add these environment secrets:

- `CLOUDFLARE_API_TOKEN`: Cloudflare API token scoped to the target account with Workers Scripts:Edit and D1:Edit permissions.
- `CLOUDFLARE_ACCOUNT_ID`: target Cloudflare account ID.
- `CLOUDFLARE_D1_DATABASE_ID`: ID of a separately created D1 database named exactly `govehicle-staging`.

Do not paste API tokens into chat, source files, workflow YAML, or commit history.

## Run

From GitHub Actions, select **Deploy GoVehicle Cloudflare staging**, choose **Run workflow**, and enter `DEPLOY-STAGING` as the confirmation input. The workflow applies the repository's D1 migrations to the staging database and deploys only the staging Worker.

## Safety

- No production database ID or production Worker name is used.
- Firebase remains the existing identity provider.
- This does not import, delete, or modify Firestore data.
- Razorpay remains Test Mode; no live payment credentials are added.
- Do not run this workflow until the D1 database has been created separately and the three secrets have been added to the protected GitHub environment.
- The workflow is manual-only and does not run on pushes or pull requests.
