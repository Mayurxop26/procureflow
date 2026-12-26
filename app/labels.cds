// Labels and display rules shared by all apps. They are set once on the data model and inherited by every service.
using {procureflow as db} from '../db/schema';

annotate db.RequisitionStatuses with {
  code        @title: 'Status'  @Common: { Text: name, TextArrangement: #TextOnly };
  name        @title: 'Status';
  criticality @UI.Hidden;
};

annotate db.UserRoles with {
  code @title: 'Role'  @Common: { Text: name, TextArrangement: #TextOnly };
  name @title: 'Role';
};

annotate db.Departments with {
  code @title: 'Department code'  @Common: { Text: name, TextArrangement: #TextFirst };
  name @title: 'Department name';
};

annotate db.Users with {
  ID           @UI.Hidden;
  fullName     @title: 'Name';
  email        @title: 'Email';
  active       @title: 'Active';
  department   @title: 'Department'  @Common: { Text: department.name, TextArrangement: #TextOnly };
  role         @title: 'Role'  @Common: { Text: roleInfo.name, TextArrangement: #TextOnly };
};

annotate db.Requisitions with {
  ID            @UI.Hidden;
  requisitionNo @title: 'Request number';
  employee      @UI.Hidden;
  description   @title: 'Purpose'  @UI.MultiLineText;
  totalAmount   @title: 'Total (INR)';
  createdAt     @title: 'Created on';
  modifiedAt    @title: 'Last changed on';
  status        @title: 'Status'  @Common: { Text: statusInfo.name, TextArrangement: #TextOnly };
};

annotate db.RequisitionItems with {
  ID          @UI.Hidden;
  requisition @UI.Hidden;
  productName @title: 'Product';
  quantity    @title: 'Quantity';
  unitPrice   @title: 'Unit price (INR)';
  totalPrice  @title: 'Total (INR)';
};

annotate db.Approvals with {
  ID          @UI.Hidden;
  requisition @UI.Hidden;
  manager     @UI.Hidden;
  level       @title: 'Level';
  decision    @title: 'Decision'  @Common: { Text: decisionInfo.name, TextArrangement: #TextOnly };
  comments    @title: 'Comments'  @UI.MultiLineText;
  decidedAt   @title: 'Decided on';
};

annotate db.ApprovalHistory with {
  ID             @UI.Hidden;
  requisition    @UI.Hidden;
  user           @UI.Hidden;
  previousStatus @title: 'From'  @Common: { Text: previousStatusInfo.name, TextArrangement: #TextOnly };
  newStatus      @title: 'To'  @Common: { Text: newStatusInfo.name, TextArrangement: #TextOnly };
  action         @UI.Hidden;
  timestamp      @title: 'Time';
};
