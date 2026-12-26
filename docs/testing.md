# Test report

Run all tests with `npm test`. They use temporary databases and never touch `db.sqlite`.

Last full run: 26 December 2026, 70 of 70 passed.

## What is covered

| File | Covers |
|---|---|
| `database.test.js` | Tables, links between them, unique values, calculated totals |
| `auth.test.js` | Login, logout, lockout, which role reaches which service |
| `workflow.test.js` | Create, edit, submit, approve, reject, audit trail, simultaneous decisions |
| `admin.test.js` | Users, departments, analytics |
| `frontend.test.js` | The browser code against the running services |
| `integration.test.js` | The whole chain down to the database file |
| `security.test.js` | Every service address with the wrong role and with no login, password hashes, sessions, page headers |
| `input.test.js` | Wrong, extreme and broken input |

## Faults found in the final test phase

| Fault | Effect | Fix |
|---|---|---|
| Password hashes were reachable through links, for example `$select=employee/passwordHash` | An employee could read their own hash, and use filters to work out a manager's | `@cds.api.ignore` on the field in `db/schema.cds` |
| A `{` in a rejection comment was read as SAPUI5 code | The notification bell did not open | Text typed by people is escaped in `app/shared/` |
| No limit on items per request | One request could hold any number of items | At most 100 |
| Invalid request IDs were accepted; existing IDs and department codes gave a server error that named the database table | Bad data, and internal details shown | Checked first, with a clear message |
| Department codes such as `A B/C` or `it` next to `IT` were accepted | Confusing master data | 2 to 10 capital letters or digits |
| Email addresses could contain `<` and `>` | Bad data | Refused |
| Other websites could show the app inside their own page | A user could be tricked into clicking Approve | `X-Frame-Options: DENY` |

## Do the tests notice faults?

13 rules were switched off, one at a time, and the tests run each time. They noticed 12. The other was the workflow's own check for a rejection reason: CAP refuses an empty reason before that check runs, so the rule still held.

## Checked by hand in a browser

- Creating, submitting, approving and rejecting requests; editing a user; setting a password; deleting a department.
- HTML and script code typed as purpose, product, comment and user name appears as plain text and does not run.

## Not tested

- Clicking through the screens automatically.
- Browsers other than the one built into the Claude desktop app, real phones, and screen readers.
- Many simultaneous users over a longer time.
- A review by an independent security tester.
