using {procureflow as db} from '../db/schema';

/** Employees create, submit and track their own requisitions. */
@requires: 'Employee'
service EmployeeService {

  // Fiori saves work in progress as an "edit draft". That is separate from the DRAFT status,
  // which means "saved, but not yet sent to the manager".
  @odata.draft.enabled
  @restrict: [{ grant: '*', where: 'employee.ID = $user.userID' }]
  entity Requisitions as projection on db.Requisitions
    actions {
      action submit() returns Requisitions;
    };

  @restrict: [{ grant: '*', where: 'requisition.employee.ID = $user.userID' }]
  entity RequisitionItems as projection on db.RequisitionItems;

  @readonly
  @restrict: [{ grant: 'READ', where: 'requisition.employee.ID = $user.userID' }]
  entity Approvals as projection on db.Approvals {
    *, manager.fullName as managerName : String
  };

  @readonly
  @restrict: [{ grant: 'READ', where: 'requisition.employee.ID = $user.userID' }]
  entity ApprovalHistory as projection on db.ApprovalHistory {
    *, user.fullName as userName : String
  };
}

annotate EmployeeService.Requisitions with {
  requisitionNo @readonly;
  employee      @readonly;
  totalAmount   @readonly;
  status        @readonly;
};

annotate EmployeeService.RequisitionItems with {
  productName @mandatory;
  quantity    @mandatory  @assert.range: [1, 10000];
  unitPrice   @mandatory  @assert.range: [0.01, 9999999.99];
};
