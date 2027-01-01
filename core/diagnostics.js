export function diagnosticReport(state, browserInfo, version) {
  const { config, access, helper } = state;
  return {
    extensionVersion: version,
    browser: browserInfo.name,
    browserVersion: browserInfo.version,
    selectedMode: config.mode,
    effectiveMode: state.effective,
    proxyControl: access.level,
    proxyPermission: access.proxy,
    hostAccess: access.hosts,
    privateWindowAccess: access.privateAllowed,
    requestBlocking: access.blocking,
    nodes: config.nodes.length,
    enabledRules: config.rules.filter(item => item.enabled).length,
    enabledMappings: config.mappings.filter(item => item.enabled).length,
    nativeConnection: helper.connection,
    helperVersion: helper.version,
    proxyRunning: helper.running,
    mappingSync: helper.synchronized,
    logging: state.logging,
    lastError: helper.error ?? state.issue ?? (state.settingsIssue ? "settings_error" : null)
  };
}
