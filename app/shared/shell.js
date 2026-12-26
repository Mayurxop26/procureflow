// Page frame around every app: header, side navigation, notifications and sign-out.
sap.ui.define([
  'sap/tnt/ToolPage', 'sap/tnt/SideNavigation', 'sap/tnt/NavigationList', 'sap/tnt/NavigationListItem',
  'sap/f/ShellBar', 'sap/m/Avatar', 'sap/m/Menu', 'sap/m/MenuItem', 'sap/ui/core/ComponentContainer',
  'sap/ui/core/BusyIndicator', 'sap/ui/core/routing/HashChanger', 'sap/ui/Device', 'sap/ui/base/ManagedObject', 'procureflow/shared/api', 'procureflow/shared/notifications'
], (ToolPage, SideNavigation, NavigationList, NavigationListItem, ShellBar, Avatar, Menu, MenuItem,
  ComponentContainer, BusyIndicator, HashChanger, Device, ManagedObject, api, connectNotifications) => {
  'use strict'

  // SAPUI5 reads {...} in constructor settings as a data binding, so text typed by people must be escaped.
  const plain = ManagedObject.escapeSettingsValue

  // key = start of the address after "#"
  const WORKSPACES = {
    EMPLOYEE: {
      component: 'procureflow.employee', title: 'Employee',
      pages: [['', 'Dashboard', 'home'], ['Requisitions', 'My Requests', 'cart']]
    },
    MANAGER: {
      component: 'procureflow.manager', title: 'Manager',
      pages: [['', 'Dashboard', 'home'], ['Requisitions', 'Approval Inbox', 'inbox'], ['Approvals', 'Approval History', 'history']]
    },
    ADMIN: {
      component: 'procureflow.admin', title: 'Administration',
      pages: [
        ['', 'Dashboard', 'home'], ['Requisitions', 'All Requests', 'cart'], ['Reports', 'Reports and Analytics', 'bar-chart'],
        ['ApprovalHistory', 'Audit History', 'history'], ['Users', 'Users', 'group'], ['Departments', 'Departments', 'building']
      ]
    }
  }

  async function signOut() {
    await fetch('/auth/logout', { method: 'POST' })
    window.location.replace('/')
  }

  async function start() {
    const user = await api.getJSON('/auth/me')
    const workspace = WORKSPACES[user.role]
    const hashChanger = HashChanger.getInstance()
    let app // the component of this role's workspace, once loaded

    const navigation = new NavigationList({
      items: workspace.pages.map(([key, text, icon]) =>
        new NavigationListItem({ key: key || 'Dashboard', text, icon: `sap-icon://${icon}`, select: () => {
          // Leaving a half-finished edit keeps its draft, but the next page must not start in edit mode.
          app?.getModel('ui')?.setProperty('/isEditable', false)
          hashChanger.setHash(key)
          if (Device.system.phone) page.setSideExpanded(false)
        } }))
    })
    const markCurrent = () => {
      const key = hashChanger.getHash().match(/^\/?(\w*)/)[1]
      navigation.setSelectedKey(key || 'Dashboard')
    }

    const profileMenu = new Menu({
      items: [
        new MenuItem({ text: plain(`${user.fullName} (${workspace.title}, ${user.department})`), icon: 'sap-icon://employee', enabled: false }),
        new MenuItem({ text: 'Sign out', icon: 'sap-icon://log', startsSection: true, press: signOut })
      ]
    })
    const shellBar = new ShellBar({
      title: 'ProcureFlow', secondTitle: workspace.title, homeIcon: 'shared/logo.svg', homeIconTooltip: 'Dashboard',
      showMenuButton: true,
      menuButtonPressed: () => page.toggleSideContentMode(),
      homeIconPressed: () => hashChanger.setHash(''),
      profile: new Avatar({ initials: plain(user.fullName.split(' ').map(word => word[0]).join('').slice(0, 2)), tooltip: 'Profile' }),
      avatarPressed: event => profileMenu.openBy(event.getParameter('avatar')),
      dependents: [profileMenu]
    })

    const page = new ToolPage({
      header: shellBar,
      sideContent: new SideNavigation({ item: navigation }),
      sideExpanded: window.innerWidth >= 1024, // leave the room to the page on small windows
      mainContents: [new ComponentContainer({
        name: workspace.component, manifest: true, async: true, height: '100%', width: '100%',
        settings: { id: workspace.component },
        componentCreated: event => { app = event.getParameter('component'); BusyIndicator.hide() }
      })]
    })
    page.placeAt('content')
    BusyIndicator.show(0) // the first visit downloads SAPUI5, which can take a while

    hashChanger.init()
    hashChanger.attachEvent('hashChanged', markCurrent)
    markCurrent()
    connectNotifications(shellBar, user)

    // Notice an expired session when the person comes back to the tab.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) api.getJSON('/auth/me').catch(() => {})
    })
  }

  start()
})
