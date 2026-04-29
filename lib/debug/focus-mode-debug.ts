/**
 * Focus Mode Debug Logger - Comprehensive logging for debugging focus mode
 */

const DEBUG_ENABLED = typeof window !== 'undefined' && (window as any).__DEBUG_FOCUS_MODE === true

export const focusModeDebug = {
  /**
   * Log button click events
   */
  logButtonClick: (buttonType: 'split' | 'full', nodeId: string) => {
    if (!DEBUG_ENABLED) return
    const timestamp = new Date().toLocaleTimeString()
    const icon = buttonType === 'split' ? '📊' : '🖥️'
    console.log(
      `%c${icon} [${timestamp}] Button Click: ${buttonType.toUpperCase()} for node ${nodeId}`,
      'color: #FFB6C1; font-weight: bold; background: #1a1a1a; padding: 4px 8px; border-radius: 3px;'
    )
  },

  /**
   * Log store state changes
   */
  logStoreStateChange: (prevMode: string, newMode: string, focusedNodeId: string | null) => {
    if (!DEBUG_ENABLED) return
    const timestamp = new Date().toLocaleTimeString()
    console.log(
      `%c📦 [${timestamp}] Store State: ${prevMode} → ${newMode} (node: ${focusedNodeId})`,
      'color: #87CEEB; font-weight: bold; background: #1a1a1a; padding: 4px 8px; border-radius: 3px;'
    )
  },

  /**
   * Log component render
   */
  logComponentRender: (componentName: string, props: Record<string, any>) => {
    if (!DEBUG_ENABLED) return
    const timestamp = new Date().toLocaleTimeString()
    console.log(
      `%c🎨 [${timestamp}] Render: ${componentName}`,
      'color: #90EE90; font-weight: bold; background: #1a1a1a; padding: 4px 8px; border-radius: 3px;',
      props
    )
  },

  /**
   * Log focus mode enter/exit
   */
  logFocusModeToggle: (entering: boolean, mode: string, nodeId: string | null) => {
    if (!DEBUG_ENABLED) return
    const timestamp = new Date().toLocaleTimeString()
    const action = entering ? 'ENTER' : 'EXIT'
    const color = entering ? '#FFD700' : '#FF6347'
    console.log(
      `%c⚡ [${timestamp}] Focus Mode ${action}: ${mode} (node: ${nodeId})`,
      `color: ${color}; font-weight: bold; background: #1a1a1a; padding: 4px 8px; border-radius: 3px;`
    )
  },

  /**
   * Log full diagnostics
   */
  logFullDiagnostics: (state: any) => {
    if (!DEBUG_ENABLED) return
    console.group('🔍 FULL FOCUS MODE DIAGNOSTICS')
    console.table({
      'Current Mode': state.currentMode,
      'Focused Node ID': state.focusedNodeId,
      'Half Screen Side': state.halfScreenSide,
      'Is In Focus': state.currentMode === 'focus_full' || state.currentMode === 'focus_half',
      'History Length': state.focusHistory?.length || 0,
      'History Index': state.historyIndex,
      'Timestamp': new Date().toLocaleTimeString(),
    })
    console.log('Full State:', state)
    console.groupEnd()
  },

  /**
   * Enable debugging in console
   */
  enableDebugMode: () => {
    if (typeof window !== 'undefined') {
      (window as any).__DEBUG_FOCUS_MODE = true
      console.log('%c🎯 Focus Mode Debug Mode ENABLED', 'color: #00FF00; font-weight: bold; font-size: 16px;')
      console.log('Run focusModeDebug.logFullDiagnostics(state) to see full diagnostics')
    }
  },

  /**
   * Disable debugging
   */
  disableDebugMode: () => {
    if (typeof window !== 'undefined') {
      (window as any).__DEBUG_FOCUS_MODE = false
      console.log('%c🎯 Focus Mode Debug Mode DISABLED', 'color: #FF0000; font-weight: bold; font-size: 16px;')
    }
  },
}
