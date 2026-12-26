sap.ui.define(['sap/fe/core/AppComponent', 'sap/ui/core/Element'], (AppComponent, Element) => {
  'use strict'

  // Fiori Elements action dialogs ignore @Common.Masked and show passwords as plain text.
  // So hide the text as soon as such a field gets the focus, before anything can be typed.
  // "APD_::password" is the ID that Fiori Elements gives the action parameter "password".
  function maskPassword(event) {
    if (!event.target.id?.startsWith('APD_::password-inner')) return
    const input = Element.closestTo(event.target)
    if (input?.setType && input.getType() !== 'Password') input.setType('Password').setAutocomplete(false)
  }

  return AppComponent.extend('procureflow.admin.Component', {
    metadata: { manifest: 'json' },
    init(...args) {
      AppComponent.prototype.init.apply(this, args)
      document.addEventListener('focusin', maskPassword)
    },
    exit(...args) {
      document.removeEventListener('focusin', maskPassword)
      AppComponent.prototype.exit?.apply(this, args)
    }
  })
})
