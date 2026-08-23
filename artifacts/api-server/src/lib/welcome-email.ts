import { randomBytes } from "node:crypto";

const PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export function generateTemporaryPassword(): string {
  const bytes = randomBytes(12);
  let raw = "";
  for (const byte of bytes) {
    raw += PASSWORD_ALPHABET[byte % PASSWORD_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function appLoginUrl(): string {
  const base =
    process.env.APP_PUBLIC_URL ||
    process.env.APP_URL ||
    "https://stepupapp.co";
  return `${base.replace(/\/$/, "")}/auth`;
}

export function mailFromAddress(): string {
  return (
    process.env.MAIL_FROM ||
    process.env.SMTP_FROM ||
    "StepUp <noreply@stepupapp.co>"
  );
}

export function buildWelcomeEmail(input: {
  fullName: string;
  email: string;
  password: string;
  loginUrl?: string;
}): { subject: string; text: string; html: string } {
  const loginUrl = input.loginUrl || appLoginUrl();
  const name = input.fullName.trim() || "there";
  const subject = "Welcome to StepUp app";
  const text = [
    "Welcome to StepUp app",
    "",
    `Hello ${name},`,
    "",
    "Your account is ready. Sign in with these details:",
    `Email: ${input.email}`,
    `Password: ${input.password}`,
    `Sign in: ${loginUrl}`,
    "",
    "Please change your password after the first login.",
    "",
    "— The StepUp team",
    "",
    "---",
    "",
    `שלום ${name},`,
    "ברוכים הבאים ל-StepUp.",
    `אימייל: ${input.email}`,
    `סיסמה: ${input.password}`,
    `כניסה: ${loginUrl}`,
    "מומלץ לשנות את הסיסמה אחרי הכניסה הראשונה.",
  ].join("\n");

  const html = `<!DOCTYPE html>
<html>
  <body dir="ltr" style="font-family: Arial, sans-serif; line-height: 1.5; color: #0f172a;">
    <h1 style="color: #4f46e5; font-size: 22px;">Welcome to StepUp app</h1>
    <p>Hello ${escapeHtml(name)},</p>
    <p>Your account is ready. Sign in with these details:</p>
    <p>
      <strong>Email:</strong> ${escapeHtml(input.email)}<br/>
      <strong>Password:</strong> ${escapeHtml(input.password)}<br/>
      <strong>Sign in:</strong> <a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a>
    </p>
    <p>Please change your password after the first login.</p>
    <p>— The StepUp team</p>
    <hr/>
    <div dir="rtl">
      <p>שלום ${escapeHtml(name)},</p>
      <p>ברוכים הבאים ל-StepUp.</p>
      <p>
        <strong>אימייל:</strong> ${escapeHtml(input.email)}<br/>
        <strong>סיסמה:</strong> ${escapeHtml(input.password)}<br/>
        <strong>כניסה:</strong> <a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a>
      </p>
      <p>מומלץ לשנות את הסיסמה אחרי הכניסה הראשונה.</p>
    </div>
  </body>
</html>`;

  return { subject, text, html };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function resendApiKey(): string | undefined {
  if (process.env.RESEND_API_KEY) return process.env.RESEND_API_KEY;
  const host = (process.env.SMTP_HOST || "").toLowerCase();
  const user = (process.env.SMTP_USER || "").toLowerCase();
  if (host.includes("resend") || user === "resend") {
    return process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
  }
  return undefined;
}

async function sendViaResend(input: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  apiKey: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: input.from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      html: input.html,
    }),
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    return { ok: false, error: `resend ${response.status}: ${body.slice(0, 200)}` };
  }
  return { ok: true };
}

async function sendViaSmtp(input: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
  if (!host || !user || !pass) {
    return { ok: false, error: "missing SMTP_HOST / SMTP_USER / SMTP_PASS" };
  }
  try {
    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT || 465),
      secure: String(process.env.SMTP_PORT || "465") !== "587",
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: input.from,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: message };
  }
}

export async function sendWelcomeEmail(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const from = mailFromAddress();
  const message = buildWelcomeEmail({
    fullName: input.fullName,
    email: input.email,
    password: input.password,
  });
  const apiKey = resendApiKey();
  if (apiKey) {
    const sent = await sendViaResend({
      from,
      to: input.email,
      ...message,
      apiKey,
    });
    if (sent.ok) return sent;
    console.warn("[welcome-email] resend failed:", sent.error);
  }
  if (process.env.SMTP_HOST) {
    return sendViaSmtp({ from, to: input.email, ...message });
  }
  if (apiKey) {
    return { ok: false, error: "resend send failed" };
  }
  return { ok: false, error: "mail is not configured (RESEND_API_KEY or SMTP_*)" };
}
