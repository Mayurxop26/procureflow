// Screens "My Requests" and "Request details" of the employee app.
using {EmployeeService} from '../../srv/employee-service';

annotate EmployeeService.Requisitions with @(
  UI: {
    HeaderInfo: {
      TypeName: 'Purchase Request', TypeNamePlural: 'Purchase Requests',
      Title: { Value: requisitionNo }, Description: { Value: description }
    },
    SelectionFields: [status, createdAt, totalAmount],
    LineItem: [
      { Value: requisitionNo, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: '9rem' } },
      { Value: description, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: 'auto' } },
      { Value: createdAt },
      { Value: totalAmount, ![@UI.Importance]: #High },
      { Value: status, Criticality: statusInfo.criticality, ![@UI.Importance]: #High }
    ],
    PresentationVariant: { SortOrder: [{ Property: createdAt, Descending: true }], Visualizations: ['@UI.LineItem'] },
    // Only an unsent request can be edited or submitted.
    UpdateHidden: { $edmJson: { $Ne: [{ $Path: 'status' }, 'DRAFT'] } },
    DeleteHidden: true,
    Identification: [{
      $Type: 'UI.DataFieldForAction', Action: 'EmployeeService.submit', Label: 'Submit for Approval',
      Criticality: #Positive, ![@UI.Hidden]: { $edmJson: { $Ne: [{ $Path: 'status' }, 'DRAFT'] } }
    }],
    HeaderFacets: [
      { $Type: 'UI.ReferenceFacet', Target: '@UI.DataPoint#status' },
      { $Type: 'UI.ReferenceFacet', Target: '@UI.DataPoint#total' }
    ],
    DataPoint #status: { Title: 'Status', Value: status, Criticality: statusInfo.criticality },
    DataPoint #total: { Title: 'Total (INR)', Value: totalAmount },
    FieldGroup #request: { Data: [{ Value: description }, { Value: createdAt }, { Value: modifiedAt }] },
    Facets: [
      { $Type: 'UI.ReferenceFacet', ID: 'Request', Label: 'Request', Target: '@UI.FieldGroup#request' },
      { $Type: 'UI.ReferenceFacet', ID: 'Items', Label: 'Items', Target: 'items/@UI.LineItem' },
      { $Type: 'UI.ReferenceFacet', ID: 'Decision', Label: 'Decision', Target: 'approvals/@UI.LineItem', ![@UI.Hidden]: { $edmJson: { $Not: { $Path: 'IsActiveEntity' } } } },
      { $Type: 'UI.ReferenceFacet', ID: 'History', Label: 'History', Target: 'history/@UI.PresentationVariant', ![@UI.Hidden]: { $edmJson: { $Not: { $Path: 'IsActiveEntity' } } } }
    ]
  }
) {
  createdAt  @readonly;
  modifiedAt @readonly;
  status     @Common.ValueListWithFixedValues  @Common.ValueList: {
    CollectionPath: 'RequisitionStatuses',
    Parameters: [{ $Type: 'Common.ValueListParameterInOut', LocalDataProperty: status, ValueListProperty: 'code' }]
  };
} actions {
  @Common.IsActionCritical: true
  @Core.OperationAvailable: { $edmJson: { $And: [
    { $Eq: [{ $Path: 'in/status' }, 'DRAFT'] }, { $Eq: [{ $Path: 'in/IsActiveEntity' }, true] }
  ] } }
  @Common.SideEffects: { TargetProperties: ['in/status', 'in/modifiedAt'], TargetEntities: [in.statusInfo, in.history] }
  submit;
};

annotate EmployeeService.RequisitionItems with @(
  UI: {
    HeaderInfo: { TypeName: 'Item', TypeNamePlural: 'Items', Title: { Value: productName } },
    LineItem: [
      { Value: productName, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: 'auto' } },
      { Value: quantity },
      { Value: unitPrice },
      { Value: totalPrice, ![@UI.Importance]: #High }
    ]
  },
  // The server recalculates the totals after these changes, and the screen reloads them.
  Common.SideEffects #prices: {
    SourceProperties: [quantity, unitPrice],
    TargetProperties: ['totalPrice', 'requisition/totalAmount']
  }
) {
  totalPrice @readonly;
};

annotate EmployeeService.Requisitions with @(
  Common.SideEffects #items: { SourceEntities: [items], TargetProperties: ['totalAmount'] }
);

annotate EmployeeService.Approvals with @(
  UI.LineItem: [
    { Value: decision, Criticality: decisionInfo.criticality },
    { Value: comments, ![@HTML5.CssDefaults]: { width: 'auto' } },
    { Value: managerName, ![@HTML5.CssDefaults]: { width: '10rem' } },
    { Value: decidedAt }
  ]
) {
  managerName @title: 'Manager';
};

annotate EmployeeService.ApprovalHistory with @(
  UI: {
    LineItem: [
      { Value: timestamp },
      { Value: previousStatus },
      { Value: newStatus, Criticality: newStatusInfo.criticality },
      { Value: userName, ![@HTML5.CssDefaults]: { width: 'auto' } }
    ],
    PresentationVariant: { SortOrder: [{ Property: timestamp }], Visualizations: ['@UI.LineItem'] }
  }
) {
  userName @title: 'Changed by';
};

// These short lists inside a request need no search field.
annotate EmployeeService.RequisitionItems with @Capabilities.SearchRestrictions.Searchable: false;
annotate EmployeeService.Approvals with @Capabilities.SearchRestrictions.Searchable: false;
annotate EmployeeService.ApprovalHistory with @Capabilities.SearchRestrictions.Searchable: false;
