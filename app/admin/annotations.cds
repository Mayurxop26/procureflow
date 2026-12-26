// Lists and detail screens of the administration app.
using {AdminService} from '../../srv/admin-service';

annotate AdminService.Requisitions with @(
  UI: {
    HeaderInfo: {
      TypeName: 'Purchase Request', TypeNamePlural: 'Purchase Requests',
      Title: { Value: requisitionNo }, Description: { Value: description }
    },
    SelectionFields: [status, departmentName, employeeName, createdAt],
    LineItem: [
      { Value: requisitionNo, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: '9rem' } },
      { Value: employeeName, ![@HTML5.CssDefaults]: { width: '10rem' } }, { Value: departmentName, ![@HTML5.CssDefaults]: { width: 'auto' } }, { Value: description, ![@HTML5.CssDefaults]: { width: 'auto' } }, { Value: createdAt },
      { Value: totalAmount, ![@UI.Importance]: #High },
      { Value: status, Criticality: statusInfo.criticality, ![@UI.Importance]: #High }
    ],
    PresentationVariant: { SortOrder: [{ Property: createdAt, Descending: true }], Visualizations: ['@UI.LineItem'] },
    HeaderFacets: [
      { $Type: 'UI.ReferenceFacet', Target: '@UI.DataPoint#status' },
      { $Type: 'UI.ReferenceFacet', Target: '@UI.DataPoint#total' }
    ],
    DataPoint #status: { Title: 'Status', Value: status, Criticality: statusInfo.criticality },
    DataPoint #total: { Title: 'Total (INR)', Value: totalAmount },
    FieldGroup #request: { Data: [
      { Value: employeeName }, { Value: departmentName }, { Value: createdAt }, { Value: description }
    ] },
    Facets: [
      { $Type: 'UI.ReferenceFacet', ID: 'Request', Label: 'Request', Target: '@UI.FieldGroup#request' },
      { $Type: 'UI.ReferenceFacet', ID: 'Items', Label: 'Items', Target: 'items/@UI.LineItem' },
      { $Type: 'UI.ReferenceFacet', ID: 'Decision', Label: 'Decision', Target: 'approvals/@UI.LineItem' },
      { $Type: 'UI.ReferenceFacet', ID: 'History', Label: 'History', Target: 'history/@UI.PresentationVariant#request' }
    ]
  }
) {
  employeeName   @title: 'Requested by';
  departmentName @title: 'Department';
  status         @Common.ValueListWithFixedValues  @Common.ValueList: {
    CollectionPath: 'RequisitionStatuses',
    Parameters: [{ $Type: 'Common.ValueListParameterInOut', LocalDataProperty: status, ValueListProperty: 'code' }]
  };
};

annotate AdminService.RequisitionItems with @(
  UI.LineItem: [{ Value: productName, ![@HTML5.CssDefaults]: { width: 'auto' } }, { Value: quantity }, { Value: unitPrice }, { Value: totalPrice }]
);

annotate AdminService.Approvals with @(
  UI.LineItem: [
    { Value: decision, Criticality: decisionInfo.criticality },
    { Value: comments, ![@HTML5.CssDefaults]: { width: 'auto' } }, { Value: managerName, ![@HTML5.CssDefaults]: { width: '10rem' } }, { Value: decidedAt }
  ]
) {
  managerName @title: 'Manager';
};

annotate AdminService.ApprovalHistory with @(
  UI: {
    HeaderInfo: { TypeName: 'Audit Entry', TypeNamePlural: 'Audit Entries', Title: { Value: requisitionNo } },
    SelectionFields: [requisitionNo, newStatus, userName, timestamp],
    LineItem: [
      { Value: timestamp }, { Value: requisitionNo, ![@HTML5.CssDefaults]: { width: '9rem' } }, { Value: previousStatus },
      { Value: newStatus, Criticality: newStatusInfo.criticality }, { Value: userName, ![@HTML5.CssDefaults]: { width: 'auto' } }
    ],
    LineItem #request: [
      { Value: timestamp }, { Value: previousStatus },
      { Value: newStatus, Criticality: newStatusInfo.criticality }, { Value: userName, ![@HTML5.CssDefaults]: { width: 'auto' } }
    ],
    PresentationVariant: { SortOrder: [{ Property: timestamp, Descending: true }], Visualizations: ['@UI.LineItem'] },
    PresentationVariant #request: { SortOrder: [{ Property: timestamp }], Visualizations: ['@UI.LineItem#request'] }
  }
) {
  requisitionNo @title: 'Request number';
  userName      @title: 'Changed by';
  newStatus     @Common.ValueListWithFixedValues  @Common.ValueList: {
    CollectionPath: 'RequisitionStatuses',
    Parameters: [{ $Type: 'Common.ValueListParameterInOut', LocalDataProperty: newStatus, ValueListProperty: 'code' }]
  };
};

annotate AdminService.Users with @(
  UI: {
    HeaderInfo: { TypeName: 'User', TypeNamePlural: 'Users', Title: { Value: fullName }, Description: { Value: email } },
    SelectionFields: [role, department_code, active],
    LineItem: [
      { $Type: 'UI.DataFieldForAction', Action: 'AdminService.EntityContainer/createUser', Label: 'Create User' },
      { Value: fullName, ![@HTML5.CssDefaults]: { width: '12rem' } }, { Value: email, ![@HTML5.CssDefaults]: { width: '16rem' } },
      { Value: role, ![@HTML5.CssDefaults]: { width: '9rem' } },
      { Value: department_code, ![@HTML5.CssDefaults]: { width: '12rem' } },
      { Value: active, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: '6rem' } }
    ],
    PresentationVariant: { SortOrder: [{ Property: fullName }], Visualizations: ['@UI.LineItem'] },
    CreateHidden: true,
    DeleteHidden: true,
    Identification: [
      { $Type: 'UI.DataFieldForAction', Action: 'AdminService.setPassword', Label: 'Set Password' }
    ],
    FieldGroup #user: { Data: [
      { Value: fullName }, { Value: email }, { Value: role }, { Value: department_code }, { Value: active }
    ] },
    Facets: [{ $Type: 'UI.ReferenceFacet', ID: 'User', Label: 'User', Target: '@UI.FieldGroup#user' }]
  }
) {
  role       @Common.ValueListWithFixedValues  @Common.ValueList: {
    CollectionPath: 'UserRoles',
    Parameters: [{ $Type: 'Common.ValueListParameterInOut', LocalDataProperty: role, ValueListProperty: 'code' }]
  };
  department @Common.ValueListWithFixedValues  @Common.ValueList: {
    CollectionPath: 'Departments',
    Parameters: [{ $Type: 'Common.ValueListParameterInOut', LocalDataProperty: department_code, ValueListProperty: 'code' }]
  };
} actions {
  @Core.OperationAvailable: { $edmJson: { $Path: 'in/IsActiveEntity' } }
  setPassword(password @title: 'New password (10 characters or more)'  @Common.Masked);
};

annotate AdminService.createUser with @(
  Common.SideEffects: { TargetEntities: ['/AdminService.EntityContainer/Users'] }
) (
  fullName        @title: 'Name',
  email           @title: 'Email',
  role            @title: 'Role'  @Common.ValueListWithFixedValues  @Common.ValueList: {
    CollectionPath: 'UserRoles',
    Parameters: [{ $Type: 'Common.ValueListParameterInOut', LocalDataProperty: role, ValueListProperty: 'code' }]
  },
  department_code @title: 'Department'  @Common.ValueListWithFixedValues  @Common.ValueList: {
    CollectionPath: 'Departments',
    Parameters: [{ $Type: 'Common.ValueListParameterInOut', LocalDataProperty: department_code, ValueListProperty: 'code' }]
  },
  password        @title: 'Initial password (10 characters or more)'  @Common.Masked
);

annotate AdminService.Departments with @(
  UI: {
    HeaderInfo: { TypeName: 'Department', TypeNamePlural: 'Departments', Title: { Value: name }, Description: { Value: code } },
    LineItem: [{ Value: code, Label: 'Department', ![@HTML5.CssDefaults]: { width: '20rem' } }], // shows name and code
    PresentationVariant: { SortOrder: [{ Property: code }], Visualizations: ['@UI.LineItem'] },
    FieldGroup #department: { Data: [{ Value: code }, { Value: name }] },
    Facets: [{ $Type: 'UI.ReferenceFacet', ID: 'Department', Label: 'Department', Target: '@UI.FieldGroup#department' }]
  }
) {
  code @Core.Immutable  @mandatory;
};

// These short lists inside a request need no search field.
annotate AdminService.RequisitionItems with @Capabilities.SearchRestrictions.Searchable: false;
annotate AdminService.Approvals with @Capabilities.SearchRestrictions.Searchable: false;

// The summary has no link to the status list, but carries the name itself.
annotate AdminService.StatusSummary with {
  status @Common: { Text: statusName, TextArrangement: #TextOnly };
};
