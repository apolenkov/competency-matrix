# Review checklist

- Reproduce the reported behavior with fictional data. Check the expected result and a failure case.
- For workbook changes, verify the ratings and weights in the output and confirm existing files survive a repeated export.
- For assessment changes, check who can view and edit the result and whether restoring a rating preserves its history.
- Verify the [required checks](CONTRIBUTING.md#checks) for the change. Browser changes need a Playwright result from `pnpm test:web`, included in `pnpm check:full`.
- Check the diff and attachments for private data. Confirm the English and Russian instructions still agree.
