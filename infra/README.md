# Infrastructure (staging)

Staging Firebase project: `swift-implement-516522-s8` (display name: KageDaily Staging).
Standalone Google Cloud project, not under the `kagedaily-admin-org` organization, so the
organization's policy (service account key creation disabled) does not apply.

Chosen by the owner for staging only. Prod will use a kagedaily-named project.

Old project `kagedaily-staging` (under the organization) is to be shut down once the new
project is set up. Shutdown is permanent; confirm before running it.

Planned settings:
- Billing: billing account 014424-0AA36D-748820, budget $10/month with 50/90/100% alerts.
- Firestore: database `(default)`, location nam5 (United States). Location cannot be changed later.
- Authentication: Google and Anonymous sign-in enabled.
- Compute: score API runs as Cloud Functions under the project's own service account. No key.

## Known issue
- After the Blaze upgrade, the Firebase console sidebar showed Spark on the old project.
  Confirm the billing link on the new project. Cloud Functions need Blaze.
