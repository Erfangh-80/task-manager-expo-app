export interface RefreshReuseAuditEvent {
  event: "refresh_reuse_detected";
  userId: string;
  sessionId: string;
  tokenFamilyId: string;
  timestamp: string;
}

export interface AuthAudit {
  refreshReuseDetected(event: Omit<RefreshReuseAuditEvent, "event" | "timestamp">): void;
}

/**
 * Temporary structured logging for security events until OQ-11 defines an
 * audit store. It never receives raw tokens, hashes, or passwords.
 */
export function createConsoleAuthAudit(): AuthAudit {
  return {
    refreshReuseDetected: (event) => {
      const payload: RefreshReuseAuditEvent = {
        event: "refresh_reuse_detected",
        ...event,
        timestamp: new Date().toISOString(),
      };
      console.warn("[taskflow-auth]", JSON.stringify(payload));
    },
  };
}

export function createNoopAuthAudit(): AuthAudit {
  return {
    refreshReuseDetected: () => undefined,
  };
}
