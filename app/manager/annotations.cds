// Screens "Approval Inbox", "Approval details" and "Approval History" of the manager app.
using {ManagerService} from '../../srv/manager-service';

annotate ManagerService.Requisitions with @(
  UI: {
    HeaderInfo: {
      TypeName: 'Purchase Request', TypeNamePlural: 'Purchase Requests',
      Title: { Value: requisitionNo }, Description: { Value: description }
    },
    SelectionFields: [employeeName, createdAt, totalAmount],
    LineItem: [
      { Value: requisitionNo, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: '9rem' } },
      { Value: employeeName, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: '10rem' } },
      { Value: description, ![@HTML5.CssDefaults]: { width: 'auto' } },
      { Value: createdAt },
      { Value: totalAmount, ![@UI.Importance]: #High },
      { Value: status, Criticality: statusInfo.criticality }
    ],
    SelectionPresentationVariant #pending: {
      Text: 'Pending',
      SelectionVariant: { SelectOptions: [{ PropertyName: status, Ranges: [{ Sign: #I, Option: #EQ, Low: 'PENDING_APPROVAL' }] }] },
      PresentationVariant: { SortOrder: [{ Property: createdAt }], Visualizations: ['@UI.LineItem'] }
    },
    SelectionPresentationVariant #approved: {
      Text: 'Approved',
      SelectionVariant: { SelectOptions: [{ PropertyName: status, Ranges: [{ Sign: #I, Option: #EQ, Low: 'APPROVED' }] }] },
      PresentationVariant: { SortOrder: [{ Property: createdAt, Descending: true }], Visualizations: ['@UI.LineItem'] }
    },
    SelectionPresentationVariant #rejected: {
      Text: 'Rejected',
      SelectionVariant: { SelectOptions: [{ PropertyName: status, Ranges: [{ Sign: #I, Option: #EQ, Low: 'REJECTED' }] }] },
      PresentationVariant: { SortOrder: [{ Property: createdAt, Descending: true }], Visualizations: ['@UI.LineItem'] }
    },
    Identification: [
      { $Type: 'UI.DataFieldForAction', Action: 'ManagerService.approveRequest', Label: 'Approve', Criticality: #Positive, ![@UI.Hidden]: { $edmJson: { $Ne: [{ $Path: 'status' }, 'PENDING_APPROVAL'] } } },
      { $Type: 'UI.DataFieldForAction', Action: 'ManagerService.rejectRequest', Label: 'Reject', Criticality: #Negative, ![@UI.Hidden]: { $edmJson: { $Ne: [{ $Path: 'status' }, 'PENDING_APPROVAL'] } } }
    ],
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
      { $Type: 'UI.ReferenceFacet', ID: 'Decision', Label: 'Decision', Target: 'approvals/@UI.LineItem#request' },
      { $Type: 'UI.ReferenceFacet', ID: 'History', Label: 'History', Target: 'history/@UI.PresentationVariant' }
    ]
  }
) {
  employeeName   @title: 'Requested by';
  departmentName @title: 'Department';
} actions {
  @Core.OperationAvailable: { $edmJson: { $Eq: [{ $Path: 'in/status' }, 'PENDING_APPROVAL'] } }
  @Common.SideEffects: { TargetProperties: ['in/status'], TargetEntities: [in.statusInfo, in.approvals, in.history] }
  approveRequest(comments @title: 'Comment (optional)'  @UI.MultiLineText);

  @Core.OperationAvailable: { $edmJson: { $Eq: [{ $Path: 'in/status' }, 'PENDING_APPROVAL'] } }
  @Common.SideEffects: { TargetProperties: ['in/status'], TargetEntities: [in.statusInfo, in.approvals, in.history] }
  rejectRequest(comments @title: 'Reason for rejection'  @UI.MultiLineText);
};

annotate ManagerService.RequisitionItems with @(
  UI.LineItem: [{ Value: productName, ![@HTML5.CssDefaults]: { width: 'auto' } }, { Value: quantity }, { Value: unitPrice }, { Value: totalPrice }]
);

annotate ManagerService.Approvals with @(
  UI: {
    HeaderInfo: { TypeName: 'Decision', TypeNamePlural: 'Decisions', Title: { Value: requisitionNo } },
    SelectionFields: [decision, decidedAt, managerName],
    LineItem: [
      { Value: requisitionNo, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: '9rem' } },
      { Value: decision, Criticality: decisionInfo.criticality, ![@UI.Importance]: #High },
      { Value: comments, ![@UI.Importance]: #High, ![@HTML5.CssDefaults]: { width: 'auto' } },
      { Value: totalAmount, ![@UI.Importance]: #High },
      { Value: decidedAt, ![@UI.Importance]: #High },
      { Value: managerName, ![@HTML5.CssDefaults]: { width: '10rem' } },
      { Value: description }
    ],
    LineItem #request: [
      { Value: decision, Criticality: decisionInfo.criticality },
      { Value: comments, ![@HTML5.CssDefaults]: { width: 'auto' } }, { Value: managerName, ![@HTML5.CssDefaults]: { width: '10rem' } }, { Value: decidedAt }
    ],
    PresentationVariant: { SortOrder: [{ Property: decidedAt, Descending: true }], Visualizations: ['@UI.LineItem'] }
  }
) {
  requisitionNo @title: 'Request number';
  description   @title: 'Purpose';
  totalAmount   @title: 'Total (INR)';
  managerName   @title: 'Manager';
  decision      @Common.ValueListWithFixedValues  @Common.ValueList: {
    CollectionPath: 'RequisitionStatuses',
    Parameters: [{ $Type: 'Common.ValueListParameterInOut', LocalDataProperty: decision, ValueListProperty: 'code' }]
  };
};

annotate ManagerService.ApprovalHistory with @(
  UI: {
    LineItem: [
      { Value: timestamp }, { Value: previousStatus },
      { Value: newStatus, Criticality: newStatusInfo.criticality }, { Value: userName, ![@HTML5.CssDefaults]: { width: 'auto' } }
    ],
    PresentationVariant: { SortOrder: [{ Property: timestamp }], Visualizations: ['@UI.LineItem'] }
  }
) {
  userName @title: 'Changed by';
};

// These short lists inside a request need no search field.
annotate ManagerService.RequisitionItems with @Capabilities.SearchRestrictions.Searchable: false;
annotate ManagerService.Approvals with @Capabilities.SearchRestrictions.Searchable: false;
annotate ManagerService.ApprovalHistory with @Capabilities.SearchRestrictions.Searchable: false;
