# ProcureFlow

A procurement approval application: employees raise purchase requests, managers approve or reject them, and administrators monitor the whole process.

Built with **SAP CAP (Node.js), CDS, OData V4 and SAP Fiori Elements**, running locally on SQLite. It does not use ABAP, RAP, SAP HANA or SAP BTP. The [architecture document](docs/architecture.md) explains why and shows how the design maps to ABAP RAP.

![Manager's view of a request, with Approve and Reject](docs/screenshots/08-approval-details.png)

## Features

- **Employee:** create requests with several items, submit them, track status, read rejection reasons
- **Manager:** review department requests, approve, or reject with a mandatory comment
- **Administrator:** view all requests, spending analytics and audit history, manage users and departments
- **Employees and managers:** a notification bell for new decisions and waiting requests

## Screenshots

| Employee | Manager | Administrator |
|---|---|---|
| ![Employee dashboard](docs/screenshots/02-employee-dashboard.png) | ![Approval inbox](docs/screenshots/07-approval-inbox.png) | ![Admin dashboard](docs/screenshots/11-admin-dashboard.png) |
| ![New request](docs/screenshots/05-create-request.png) | ![Rejection with a reason](docs/screenshots/09-reject-dialog.png) | ![Reports](docs/screenshots/12-reports.png) |

All screens are in [docs/screenshots](docs/screenshots). The people and requests are fictional.

## Setup

You need [Node.js](https://nodejs.org) 22.12 or later and an internet connection.

```
npm install
npm run deploy
npm test
npm start
```

| Command | What it does |
|---|---|
| `npm run deploy` | Creates `db.sqlite` with sample data. **Running it again erases your changes.** |
| `npm test` | Runs all tests on separate temporary databases; `db.sqlite` is not touched |
| `npm start` | Starts the server at <http://localhost:4004>; press Ctrl+C to stop it |
| `npm run watch` | Same, but restarts when a file changes |

Open <http://localhost:4004> and sign in with a sample user from [test/data](test/data/README.md). The screens load SAPUI5 from SAP's servers, so the browser needs an internet connection, and the first visit takes longer.

## Project structure

| Path | Purpose |
|---|---|
| `db/` | CDS data model |
| `srv/` | Services, business logic and authentication |
| `app/` | Login page, shared page frame, and one Fiori app each for employee, manager and admin |
| `test/` | Automated tests, and sample data in `test/data/` |
| `docs/` | Documentation and screenshots |

## Documentation

- [Architecture](docs/architecture.md): layers, database diagram, workflow, security, mapping to ABAP RAP, known limits
- [Test report](docs/testing.md): what is tested, what was found, what is not covered
- [Demo script](docs/demo-script.md): a five-minute demonstration
- [Interview guide](docs/interview-guide.md): questions and answers about the project

## Licence note

SAP CAP is used under the SAP Developer License Agreement, which allows free use for testing and non-productive work. This is an independent student project, not affiliated with or endorsed by SAP.
