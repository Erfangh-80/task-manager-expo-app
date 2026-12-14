export interface RefreshReuseAuditEvent {
  event: "refresh_reuse_detected";
  userId: string;
  sessionId: string;
  tokenFamilyId: string;
  timestamp: string;
}

export interface AuthAudit {
  refreshReuseDetected(event: Omit<RefreshReuseAuditEvent, "event" | "timestamp">): void;
  passwordResetEmailDeliveryFailed?(): void;
  passwordResetRequestProcessingFailed?(): void;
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
    passwordResetEmailDeliveryFailed: () => {
      // Deliberately omit recipient, reset URL/token, SMTP error, and credentials.
      console.warn("[taskflow-auth] password_reset_email_delivery_failed");
    },
    passwordResetRequestProcessingFailed: () => {
      // Do not reveal whether the request matched a user or why persistence failed.
      console.warn("[taskflow-auth] password_reset_request_processing_failed");
    },
  };
}

export function createNoopAuthAudit(): AuthAudit {
  return {
    refreshReuseDetected: () => undefined,
    passwordResetEmailDeliveryFailed: () => undefined,
    passwordResetRequestProcessingFailed: () => undefined,
  };
}
