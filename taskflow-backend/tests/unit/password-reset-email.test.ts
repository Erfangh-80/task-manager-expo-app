import { describe, expect, it, vi } from "vitest";

import {
  createSmtpPasswordResetEmailSender,
  type PasswordResetEmail,
  type SmtpConnectionOptions,
} from "../../src/modules/auth/password-reset-email";

const message: PasswordResetEmail = {
  to: "user@example.com",
  displayName: "Noor <script>alert(1)</script>",
  resetUrl: "taskflow://password-reset?token=abc&source=email",
  expiresInSeconds: 1800,
};

describe("SMTP password reset email sender", () => {
  it("sends both HTML and plain-text templates using provider-neutral SMTP configuration", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "mail-id" });
    const transportFactory = vi.fn(() => ({ sendMail }));
    const sender = createSmtpPasswordResetEmailSender(
      {
        smtpHost: "smtp.test.invalid",
        smtpPort: 2525,
        smtpSecure: true,
        smtpUsername: "smtp-user",
        smtpPassword: "smtp-password",
        fromEmail: "no-reply@example.com",
        fromName: "TaskFlow test",
      },
      transportFactory,
    );

    await sender.send(message);

    expect(transportFactory).toHaveBeenCalledWith({
      host: "smtp.test.invalid",
      port: 2525,
      secure: true,
      auth: { user: "smtp-user", pass: "smtp-password" },
    });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0]?.[0];
    expect(mail).toMatchObject({
      from: { name: "TaskFlow test", address: "no-reply@example.com" },
      to: "user@example.com",
      subject: expect.any(String),
      text: expect.stringContaining(message.resetUrl),
      html: expect.stringContaining("&amp;source=email"),
    });
    expect(mail?.html).not.toContain("<script>");
    expect(mail?.html).toContain("&lt;script&gt;");
    expect(mail?.text).toContain("30 minutes");
    expect(mail?.html).toContain("30 minutes");
  });

  it("supports relays without SMTP authentication", async () => {
    const sendMail = vi.fn().mockResolvedValue(undefined);
    const transportFactory = vi.fn(() => ({ sendMail }));
    const sender = createSmtpPasswordResetEmailSender(
      {
        smtpHost: "relay.internal",
        smtpPort: 587,
        smtpSecure: false,
        fromEmail: "no-reply@example.com",
        fromName: "TaskFlow",
      },
      transportFactory,
    );

    await sender.send(message);

    expect(transportFactory).toHaveBeenCalledWith({
      host: "relay.internal",
      port: 587,
      secure: false,
    });
    expect(sendMail).toHaveBeenCalledOnce();
  });

  it("does not create a transport or send when SMTP/sender configuration is absent", async () => {
    const transportFactory = vi.fn(() => ({ sendMail: vi.fn() }));
    const sender = createSmtpPasswordResetEmailSender(
      {
        smtpPort: 587,
        smtpSecure: false,
        fromName: "TaskFlow",
      },
      transportFactory,
    );

    await expect(sender.send(message)).rejects.toThrow(/SMTP.*configured/i);
    expect(transportFactory).not.toHaveBeenCalled();
  });
});

// Compile-time guard that the fake transport exercises the public injection seam.
const transportOptions: SmtpConnectionOptions = {
  host: "smtp.test.invalid",
  port: 2525,
  secure: true,
};
expect(transportOptions.host).toBe("smtp.test.invalid");
