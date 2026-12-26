// Fiori Elements shows the app name above every list. This shows the name of the page instead.
// The names come from "procureflow.titles" in manifest.json.
sap.ui.define(['sap/ui/core/mvc/ControllerExtension'], ControllerExtension => {
  'use strict'

  return ControllerExtension.extend('procureflow.shared.ListTitle', {
    override: {
      onAfterRendering() {
        const view = this.base.getView()
        const titles = this.base.getAppComponent().getManifestEntry('procureflow.titles')
        const text = titles?.[view.getViewData().contextPath?.slice(1)]
        const [heading] = view.byId('fe::DynamicPageTitle')
          ?.findAggregatedObjects(true, control => control.isA('sap.m.Title')) ?? []
        if (heading && text) heading.setText(text)
      }
    }
  })
})
