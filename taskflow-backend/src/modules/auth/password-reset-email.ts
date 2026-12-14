import nodemailer from "nodemailer";
import type { SendMailOptions } from "nodemailer";

export interface PasswordResetEmail {
  to: string;
  displayName: string;
  resetUrl: string;
  expiresInSeconds: number;
}

export interface PasswordResetEmailSender {
  send(message: PasswordResetEmail): Promise<void>;
}

export interface SmtpConnectionOptions {
  host: string;
  port: number;
  secure: boolean;
  auth?: { user: string; pass: string };
}

export interface PasswordResetMailTransport {
  sendMail(options: SendMailOptions): Promise<unknown>;
}

export interface PasswordResetMailConfig {
  smtpHost?: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername?: string;
  smtpPassword?: string;
  fromEmail?: string;
  fromName: string;
}

export type PasswordResetTransportFactory = (
  options: SmtpConnectionOptions,
) => PasswordResetMailTransport;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return character;
    }
  });
}

function expiryText(expiresInSeconds: number): string {
  const minutes = Math.ceil(expiresInSeconds / 60);
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

function createNodemailerTransport(
  options: SmtpConnectionOptions,
): PasswordResetMailTransport {
  return nodemailer.createTransport(options);
}

/**
 * Provider-neutral SMTP delivery. The transport is created only when complete
 * non-secret connection settings are present; the returned adapter never logs
 * message contents, recipient addresses, reset URLs, or SMTP errors.
 */
export function createSmtpPasswordResetEmailSender(
  config: PasswordResetMailConfig,
  transportFactory: PasswordResetTransportFactory = createNodemailerTransport,
): PasswordResetEmailSender {
  const hasPartialAuth = Boolean(config.smtpUsername) !== Boolean(config.smtpPassword);

  if (hasPartialAuth) {
    throw new Error("SMTP authentication must include both username and password");
  }

  const transport =
    config.smtpHost && config.fromEmail
      ? transportFactory({
          host: config.smtpHost,
          port: config.smtpPort,
          secure: config.smtpSecure,
          ...(config.smtpUsername && config.smtpPassword
            ? { auth: { user: config.smtpUsername, pass: config.smtpPassword } }
            : {}),
        })
      : null;

  return {
    async send(message) {
      if (!transport || !config.fromEmail) {
        throw new Error("Password reset SMTP delivery is not configured");
      }

      const expiry = expiryText(message.expiresInSeconds);
      const safeName = escapeHtml(message.displayName);
      const safeUrl = escapeHtml(message.resetUrl);
      const mail: SendMailOptions = {
        from: { name: config.fromName, address: config.fromEmail },
        to: message.to,
        subject: "Reset your TaskFlow password",
        text: [
          `Hello ${message.displayName},`,
          "",
          "We received a request to reset your TaskFlow password.",
          `Use this link within ${expiry}:`,
          message.resetUrl,
          "",
          "If you did not request this, you can ignore this email.",
        ].join("\n"),
        html: [
          "<!doctype html>",
          '<html lang="en"><body>',
          `<p>Hello ${safeName},</p>`,
          "<p>We received a request to reset your TaskFlow password.</p>",
          `<p><a href="${safeUrl}">Reset your password</a>. This link expires in ${expiry}.</p>`,
          "<p>If you did not request this, you can ignore this email.</p>",
          "</body></html>",
        ].join(""),
      };

      await transport.sendMail(mail);
    },
  };
}
