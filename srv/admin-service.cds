using {procureflow as db} from '../db/schema';

/** Administrators monitor everything and maintain users and departments. */
@requires: 'Admin'
service AdminService {

  // ---------- Monitoring (read-only) ----------

  @readonly
  @cds.redirection.target
  entity Requisitions as projection on db.Requisitions {
    *,
    employee.fullName        as employeeName   : String,
    employee.department.name as departmentName : String
  };

  @readonly
  entity RequisitionItems as projection on db.RequisitionItems;

  @readonly
  entity Approvals as projection on db.Approvals {
    *,
    manager.fullName          as managerName   : String,
    requisition.requisitionNo as requisitionNo : String,
    requisition.description   as description   : String,
    requisition.totalAmount   as totalAmount   : db.Amount
  };

  @readonly
  entity ApprovalHistory as projection on db.ApprovalHistory {
    *,
    user.fullName             as userName      : String,
    requisition.requisitionNo as requisitionNo : String
  };

  // ---------- Analytics ----------

  @readonly
  entity StatusSummary as select from db.Requisitions {
    key status,
        statusInfo.name  as statusName : String(30),
        count(*)         as requests   : Integer,
        sum(totalAmount) as amount     : db.Amount
  } group by status, statusInfo.name;

  /** Submitted requests only. `approvedAmount` is the estimated expenditure. */
  @readonly
  entity DepartmentSummary as select from db.Requisitions {
    key employee.department.code as department      : String(10),
        employee.department.name as departmentName  : String(60),
        count(*)                 as requests        : Integer,
        sum(totalAmount)         as requestedAmount : db.Amount,
        sum(case when status = 'APPROVED' then totalAmount else 0 end) as approvedAmount : db.Amount
  } where status <> 'DRAFT'
    group by employee.department.code, employee.department.name;

  /** By the month (UTC) in which the request was created. CAP's substring counts from 0. */
  @readonly
  entity MonthlySummary as select from db.Requisitions {
    key substring(createdAt, 0, 7) as month          : String(7),
        count(*)                  as requests        : Integer,
        sum(totalAmount)          as requestedAmount : db.Amount,
        sum(case when status = 'APPROVED' then totalAmount else 0 end) as approvedAmount : db.Amount
  } where status <> 'DRAFT'
    group by substring(createdAt, 0, 7);

  // ---------- Master data ----------

  @odata.draft.enabled
  entity Departments as projection on db.Departments;

  @odata.draft.enabled
  @Capabilities: { InsertRestrictions.Insertable: false, DeleteRestrictions.Deletable: false }
  entity Users as projection on db.Users excluding { passwordHash }
    actions {
      action setPassword(password : String @mandatory);
    };

  action createUser(
    fullName        : String(100) @mandatory,
    email           : String(255) @mandatory,
    role            : db.UserRole @mandatory  @assert.range,
    department_code : String(10)  @mandatory,
    password        : String      @mandatory
  ) returns Users;
}

annotate AdminService.Users with {
  fullName   @mandatory;
  email      @mandatory;
  role       @mandatory  @assert.range;
  department @mandatory  @assert.target;
  active     @mandatory;
};

annotate AdminService.Departments with {
  name @mandatory;
};
