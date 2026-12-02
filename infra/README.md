# Infrastructure (staging)

Staging is the Firebase project `kagedaily-staging` (project number 156906387640),
on the Blaze plan with a $10/month budget alert. Firestore database `(default)`,
location nam5 (United States).

## Known issues
- After the Blaze upgrade, the Firebase console sidebar still showed the Spark plan.
  Check Settings > Usage and billing for the linked billing account. Firestore works
  on Spark, but Cloud Functions need Blaze. If this recurs, confirm billing status
  before deploying any function.
