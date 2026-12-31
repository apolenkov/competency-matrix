# Security policy

Do not describe a suspected vulnerability in a public issue, pull request, or discussion.

If the repository's **Security** tab offers **Report a vulnerability**, use that private form.
Otherwise, open an issue titled "Private security contact requested" with no vulnerability details
and wait for a private reporting channel.

In the private report, include the affected version or commit, the impact, and reproducible steps
with fictional data. Never attach real skill assessments, personal records, database exports,
credentials, or tokens.

Use an isolated local training instance for verification, not a live system.

## Web deployments

Keep the training instance and its sample accounts separate from work data. For work mode,
use a dedicated PostgreSQL database and the public HTTPS address of the application. Configure
the trusted proxy count for the actual deployment. Keep session cookies, identity provider
configuration and one-time password links private. Sign out on shared devices.

Treat assessment history, exported workbooks and backups as personal records. Limit access
to the people responsible for the assessment. Store backups outside the repository, restrict
access and verify restoration in an isolated environment before relying on them.
