# Demo script

A demonstration of about five minutes, live or as a screen recording.

## Prepare

1. Run `npm run deploy` to load fresh sample data. **This erases your changes.**
2. Run `npm start`.
3. Open <http://localhost:4004> once before the audience arrives. The first visit downloads SAPUI5 and is slower.
4. Keep the sample users in [test/data/README.md](../test/data/README.md) at hand, but do not show the password on screen.

To record on Windows 11, open the Snipping Tool, choose the video camera icon, then **New**. It is free and already installed.

## Show

| Time | Do | Say |
|---|---|---|
| 0:00 | Show the login page | "ProcureFlow is a purchase request approval app built with SAP CAP, CDS, OData and Fiori Elements. It runs locally on SQLite." |
| 0:20 | Sign in as Asha Verma, the employee | "Each role has its own workspace." |
| 0:35 | Create Request: enter a purpose and two items | "The server calculates the totals; a total sent by the browser is ignored." |
| 1:30 | Choose Create, then Submit for Approval | "The request is now locked. Even a direct call to the service cannot change it." |
| 1:50 | Sign out, sign in as Priya Sharma, the manager | "Managers see only their own department's requests." |
| 2:10 | Open the new request from the Approval Inbox and choose Reject | "A rejection needs a reason, and the server checks that too." |
| 2:40 | Enter a reason and reject | "Status, decision and audit entry are saved in one transaction." |
| 2:55 | Sign in as Asha again and open the bell | "The employee sees the decision and the reason." |
| 3:20 | Sign in as Arjun Rao, the administrator | "The administrator sees spending, but cannot change requests or history." |
| 3:40 | Open Reports and Analytics, then Audit History | "Every step is on record: who, when, from which status to which." |
| 4:20 | Show `app/manager/annotations.cds` in the editor | "This describes the approval inbox. Fiori Elements builds the screen from it." |
| 4:40 | Run `npm test` | "70 tests cover the roles, the workflow, invalid input and access." |

## If something goes wrong

- **The page stays empty:** check the internet connection; the screens load SAPUI5 from SAP's servers.
- **"Port 4004 is already in use":** the server is already running in another window.
- **Sign-in is locked:** five wrong passwords lock it for 15 minutes. Restarting the server clears the lock.
