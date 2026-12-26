using {procureflow as db} from '../db/schema';

/** Managers decide the submitted requisitions of their own department. */
@requires: 'Manager'
service ManagerService {

  @readonly
  @restrict: [
    { grant: 'READ', where: 'employee.department.code = $user.department' },
    { grant: ['approveRequest', 'rejectRequest'] }
  ]
  entity Requisitions as projection on db.Requisitions {
    *,
    employee.fullName        as employeeName   : String,
    employee.department.name as departmentName : String
  } where status <> 'DRAFT'
    actions {
      action approveRequest(comments : String(500)) returns Requisitions;
      action rejectRequest(comments : String(500) @mandatory) returns Requisitions;
    };

  @readonly
  @restrict: [{
    grant: 'READ',
    where: 'requisition.status <> ''DRAFT'' and requisition.employee.department.code = $user.department'
  }]
  entity RequisitionItems as projection on db.RequisitionItems;

  @readonly
  @restrict: [{ grant: 'READ', where: 'requisition.employee.department.code = $user.department' }]
  entity Approvals as projection on db.Approvals {
    *,
    manager.fullName          as managerName   : String,
    requisition.requisitionNo as requisitionNo : String,
    requisition.description   as description   : String,
    requisition.totalAmount   as totalAmount   : db.Amount
  };

  @readonly
  @restrict: [{
    grant: 'READ',
    where: 'requisition.status <> ''DRAFT'' and requisition.employee.department.code = $user.department'
  }]
  entity ApprovalHistory as projection on db.ApprovalHistory {
    *, user.fullName as userName : String
  };
}
