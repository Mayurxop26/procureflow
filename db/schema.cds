namespace procureflow;

using {cuid, managed} from '@sap/cds/common';

// ---------- Reusable types ----------

/** Amounts are in Indian rupees (INR). */
type Amount : Decimal(15, 2);

type UserRole : String(10) enum {
  EMPLOYEE;
  MANAGER;
  ADMIN;
}

type RequisitionStatus : String(20) enum {
  DRAFT;
  PENDING_APPROVAL;
  APPROVED;
  REJECTED;
}

type Decision : String(10) enum {
  APPROVED;
  REJECTED;
}

type HistoryAction : String(10) enum {
  CREATE;
  SUBMIT;
  APPROVE;
  REJECT;
}

// ---------- Display texts for codes ----------

/** Name and colour of each status. Criticality: 0 neutral, 1 red, 2 orange, 3 green. */
@cds.autoexpose  @readonly
entity RequisitionStatuses {
  key code        : RequisitionStatus;
      name        : String(30) not null;
      criticality : Integer not null;
}

@cds.autoexpose  @readonly
entity UserRoles {
  key code : UserRole;
      name : String(30) not null;
}

// ---------- Master data ----------

/** Decides which manager sees which requests. */
entity Departments {
  key code : String(10);
      name : String(60) not null;
}

@assert.unique: {email: [email]}
entity Users : cuid {
  fullName     : String(100) not null;
  email        : String(255) not null;
  /** Salted scrypt hash. Leaving it out of a service is not enough: without @cds.api.ignore,
      queries could still reach it through links, such as employee/passwordHash. */
  passwordHash : String(255) not null  @cds.api.ignore;
  role         : UserRole not null;
  roleInfo     : Association to UserRoles on roleInfo.code = role;
  department   : Association to Departments not null;
  active       : Boolean not null default true;
}

// ---------- Transactional data ----------

/** `managed` adds createdAt, createdBy, modifiedAt and modifiedBy. */
@assert.unique: {requisitionNo: [requisitionNo]}
entity Requisitions : cuid, managed {
  /** Readable number for people, for example PR-2026-0001. */
  requisitionNo : String(20) not null;
  employee      : Association to Users not null;
  /** Purpose of the purchase. */
  description   : String(500);
  /** Sum of the items, calculated by the server. */
  totalAmount   : Amount not null default 0;
  status        : RequisitionStatus not null default 'DRAFT';
  statusInfo    : Association to RequisitionStatuses on statusInfo.code = status;
  items         : Composition of many RequisitionItems
                    on items.requisition = $self;
  approvals     : Association to many Approvals
                    on approvals.requisition = $self;
  history       : Association to many ApprovalHistory
                    on history.requisition = $self;
}

entity RequisitionItems : cuid {
  requisition : Association to Requisitions not null;
  productName : String(150) not null;
  quantity    : Integer not null;
  unitPrice   : Amount not null;
  /** Calculated by the database whenever the item is saved. */
  totalPrice  : Amount = round(quantity * unitPrice, 2) stored;
}

/** One decision per approval level. Version one only uses level 1. */
@assert.unique: {decisionPerLevel: [requisition, level]}
entity Approvals : cuid {
  requisition : Association to Requisitions not null;
  manager     : Association to Users not null;
  level       : Integer not null default 1;
  decision    : Decision not null;
  decisionInfo : Association to RequisitionStatuses on decisionInfo.code = decision;
  comments    : String(500);
  decidedAt   : Timestamp not null;
}

/** Audit trail. Rows are only ever added. */
entity ApprovalHistory : cuid {
  requisition    : Association to Requisitions not null;
  user           : Association to Users not null;
  /** Empty for the first entry of a requisition. */
  previousStatus : RequisitionStatus;
  newStatus      : RequisitionStatus not null;
  previousStatusInfo : Association to RequisitionStatuses on previousStatusInfo.code = previousStatus;
  newStatusInfo      : Association to RequisitionStatuses on newStatusInfo.code = newStatus;
  action         : HistoryAction not null;
  timestamp      : Timestamp not null;
}
