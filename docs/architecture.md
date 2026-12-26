# ProcureFlow architecture

Status: version 1.0. See also the [test report](testing.md).

## 1. What this project is

ProcureFlow is a procurement approval application built with **SAP CAP (Node.js), CDS, OData V4 and SAP Fiori Elements**. It runs locally on SQLite.

| Label | Meaning here |
|---|---|
| SAP technology used | CAP, CAP CDS, SAPUI5, Fiori Elements |
| Open standard used | OData V4 |
| Not used | ABAP, RAP, SAP HANA, SAP BTP |
| Possible later | ABAP RAP backend, if SAP offers a free ABAP system again |

## 2. Why CAP

Checked on 26 December 2026:

- SAP reported its BTP trial environments, the usual route to free ABAP, as offline, with a return targeted for 2027.
- The Docker ABAP Cloud Developer Trial was reported discontinued in November 2026.
- The BTP free tier needs a commercial account, which breaks the zero-cost rule.
- CAP runs locally at no cost under SAP's developer licence for non-productive use.

## 3. Layers

```mermaid
flowchart TD
    U[Employee / Manager / Admin in browser] --> F[SAPUI5 and Fiori Elements]
    F -->|OData V4| S[CAP services: role checks]
    U -->|login| A[Login endpoint and session]
    A --> S
    S --> L[Business logic: validation, totals, workflow, audit]
    L --> M[CDS data model]
    M --> D[(SQLite file)]
```

| Folder | Purpose |
|---|---|
| `db/` | CDS data model |
| `srv/` | Services, business logic, authentication |
| `app/` | Fiori Elements apps, login and dashboards |
| `test/` | Automated tests, and sample data in `test/data/` |
| `docs/` | Documentation |

SAPUI5 loads from `ui5.sap.com`, so the interface needs an internet connection. The version is pinned to 1.148.15 in `app/home.html`.

## 4. Data model

```mermaid
erDiagram
    DEPARTMENTS ||--o{ USERS : employs
    USERS ||--o{ REQUISITIONS : creates
    REQUISITIONS ||--o{ REQUISITION_ITEMS : contains
    REQUISITIONS ||--o{ APPROVALS : receives
    USERS ||--o{ APPROVALS : decides
    REQUISITIONS ||--o{ APPROVAL_HISTORY : logs
    USERS ||--o{ APPROVAL_HISTORY : performs

    DEPARTMENTS {
        string code PK
        string name
    }
    USERS {
        uuid ID PK
        string fullName
        string email UK
        string passwordHash
        string role
        string department_code FK
        boolean active
    }
    REQUISITIONS {
        uuid ID PK
        string requisitionNo UK
        uuid employee_ID FK
        timestamp createdAt
        string description
        decimal totalAmount
        string status
    }
    REQUISITION_ITEMS {
        uuid ID PK
        uuid requisition_ID FK
        string productName
        integer quantity
        decimal unitPrice
        decimal totalPrice
    }
    APPROVALS {
        uuid ID PK
        uuid requisition_ID FK
        uuid manager_ID FK
        integer level
        string decision
        string comments
        timestamp decidedAt
    }
    APPROVAL_HISTORY {
        uuid ID PK
        uuid requisition_ID FK
        uuid user_ID FK
        string previousStatus
        string newStatus
        string action
        timestamp timestamp
    }
```

`APPROVALS.level` is always 1 in the first version. It leaves room for more approval levels later.

The database itself enforces:

- **Foreign keys.** CAP leaves these off by default; `assert_integrity` in `package.json` turns them on.
- **Unique values:** user email, requisition number, and one decision per requisition and level.
- **Item totals**, calculated as quantity × unit price.
- **Cascade delete** from a requisition to its items. A requisition with approvals or history cannot be deleted.

Allowed roles and statuses, positive quantities and the requisition total are checked by the services, not the database.

## 5. Workflow

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PENDING_APPROVAL : employee submits
    PENDING_APPROVAL --> APPROVED : manager approves
    PENDING_APPROVAL --> REJECTED : manager rejects with comment
    APPROVED --> [*]
    REJECTED --> [*]
```

Rules enforced on the server:

- A request needs a purpose and at least one item; quantity and price must be greater than zero.
- The server calculates totals and ignores any total sent by the browser.
- Only drafts can be edited, and only by their owner.
- A rejection needs a comment.
- Managers cannot decide their own requests.
- The status change, the decision and the history entry are saved in one transaction.
- History cannot be changed or deleted through any service.
- An approved requisition is not a purchase order.

## 6. Services

| Address | Role | Offers |
|---|---|---|
| `/auth/login`, `/auth/logout`, `/auth/me` | Everyone | Sign in, sign out, own profile |
| `/odata/v4/employee` | Employee | Own requisitions with items; action `submit` |
| `/odata/v4/manager` | Manager | Submitted requisitions of the department; actions `approveRequest`, `rejectRequest` |
| `/odata/v4/admin` | Admin | All requisitions, history, analytics, users, departments; actions `createUser`, `setPassword` |

`srv/lib/workflow.js` is the only code that changes a status, and it writes the history entry in the same transaction.

**Two kinds of draft.** Fiori keeps unsaved edits in a private *edit draft*. The *DRAFT status* is a saved request that has not been submitted. They are independent.

## 7. Interface

`app/index.html` is the login page, written in plain HTML so it opens fast. After login, `app/home.html` loads SAPUI5 and `app/shared/shell.js` starts the app for the user's role.

| Screen | How it is built |
|---|---|
| Lists and request, user and department pages | Fiori Elements, generated from the annotations in `app/*/annotations.cds` |
| Dashboards, Reports and Analytics | Own XML views and controllers in `app/*/webapp/ext/`, with SAPUI5 charts |
| Header, side menu, notifications | Own code in `app/shared/`; SAP Fiori launchpad is not used |

- The interface only hides what a role cannot use. The services enforce the rules.
- Notifications are read from existing decisions and waiting requests, every minute and when the page changes. The time of the last look is kept in the browser.
- Fiori Elements 1.148 ignores `@Common.Masked` in action dialogs, so `app/admin/webapp/Component.js` hides password input itself.

## 8. Security

| Role | Can see | Can do |
|---|---|---|
| Employee | Own requests | Create, edit until submitted, submit |
| Manager | Submitted requests from their department | Approve, reject |
| Admin | Everything, including audit history | Manage users and departments |

- Passwords are stored as salted `scrypt` hashes, using Node's built-in crypto module. `@cds.api.ignore` keeps them out of every service, including queries that follow links.
- Login sets a random session token in an HttpOnly, SameSite=Strict cookie. It lasts 8 hours.
- Five wrong passwords lock that email for that network address for 15 minutes.
- A wrong password, an unknown email and an inactive user all get the same answer.
- The user is read on every request, so deactivation and role changes apply at once. A new password ends existing sessions.
- Calls from other websites are not allowed, and other websites cannot show the app inside their pages.
- Text typed by people is escaped before SAPUI5 controls receive it, because SAPUI5 treats `{...}` as a data binding.

## 9. Integration tests

| File | What it proves |
|---|---|
| `test/frontend.test.js` | The real browser modules (dashboards, reports, notifications) get correct data from the running services. Every field, section and button named in the screen annotations exists. |
| `test/integration.test.js` | OData batches in the format SAPUI5 uses work from HTTP to a real SQLite file. A second connection reads the file to check rows, links, totals and history. A failed batch saves nothing, and data survives a sudden stop. |

`test/helpers/ui5.js` loads the browser modules in Node, with small stand-ins for SAPUI5.

## 10. How this maps to ABAP RAP

| ProcureFlow (CAP) | ABAP RAP equivalent |
|---|---|
| CDS entity in `db/` | Database table and CDS view entity |
| Composition of items | CDS composition |
| Service in `srv/` | Service definition and service binding |
| Bound action `approveRequest` | Action in the behavior definition |
| Event handler in JavaScript | Behavior implementation class in ABAP |
| `@requires` and `@restrict` | Authorization objects and CDS access control |
| `@UI` annotations | `@UI` annotations in a metadata extension |

The model, workflow and most interface concepts carry over. The JavaScript logic must be rewritten in ABAP, and the two CDS dialects have different syntax.

## 11. Known limits

- Node's built-in SQLite driver prints an "experimental" warning. It passed the setup test; the `better-sqlite3` package is the alternative.
- Sessions and login locks are kept in memory, so restarting the server signs everyone out.
- The audit history covers requisitions, not changes to users or departments.
- Notifications appear only inside the app; no emails are sent.
- No automated test draws or clicks a screen; that was checked by hand in a browser.
- SQLite suits a local demonstration, not many simultaneous users.
- CAP's licence limits free use to testing and non-productive work.
