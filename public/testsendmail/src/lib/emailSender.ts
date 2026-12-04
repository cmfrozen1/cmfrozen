import {
  Campaign,
  Department,
  PhishingTemplate,
  UnopenedEmailLog,
} from "@/types/simulation";

export type EmailProviderType = "apps_script" | "brevo" | "resend";

export interface EmailDeliverySettings {
  provider: EmailProviderType;
  appsScriptUrl: string;
  apiKey: string;
  senderEmail: string;
  senderName: string;
  baseUrl: string;
  updatedAt?: string;
}

export interface EmailRecipientTarget {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  department: Department;
  role: string;
  sentAt?: string;
  openDeadlineAt?: string;
}

export interface SendEmailResult {
  ok: boolean;
  error?: string;
  remainingQuota?: number;
  accountEmail?: string;
}

export interface ExternalTrackingEvent {
  campaignId: string;
  recordId: string;
  email: string;
  name?: string;
  employeeCode?: string;
  department?: Department;
  status:
    | "not_opened"
    | "unopened_expired"
    | "opened"
    | "clicked"
    | "form_interacted"
    | "reported";
  sentAt?: string;
  openDeadlineAt?: string;
  quizScore?: number;
  trainingCompleted?: boolean;
  timestamp: string;
}

const SETTINGS_STORAGE_KEY = "phishguard_email_settings_v1";

export const DEFAULT_WORKER_API_ORIGIN =
  "https://phishguard-sim-th.testsendmail.workers.dev";

export function getApiOrigin(): string {
  const envOrigin = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (envOrigin) {
    return envOrigin.replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    const { hostname, port } = window.location;
    if (hostname.endsWith(".workers.dev")) {
      return "";
    }
    if ((hostname === "localhost" || hostname === "127.0.0.1") && port === "8787") {
      return "";
    }
    return DEFAULT_WORKER_API_ORIGIN;
  }
  return DEFAULT_WORKER_API_ORIGIN;
}

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${getApiOrigin()}${normalizedPath}`;
}

export const DEFAULT_EMAIL_SETTINGS: EmailDeliverySettings = {
  provider: "apps_script",
  appsScriptUrl: "",
  apiKey: "",
  senderEmail: "",
  senderName: "IT Security Awareness",
  baseUrl: "",
};

export const APPS_SCRIPT_CODE = `/**
 * PhishGuard TH - Free Email Sender & Telemetry Tracker (Google Apps Script)
 * วิธีติดตั้ง (ฟรี 100%):
 * 1. ไปที่ https://script.google.com/ -> สร้าง New project
 * 2. ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดนี้ลงไป
 * 3. กด Deploy -> New deployment -> เลือก Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. คัดลอก Web app URL (ลงท้ายด้วย /exec) มาวางในหน้าตั้งค่าของระบบ PhishGuard TH
 */

function jsonOutput(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "ping";

  if (action === "ping") {
    return jsonOutput({
      ok: true,
      service: "PhishGuard TH Apps Script Mailer",
      remainingQuota: MailApp.getRemainingDailyQuota(),
      accountEmail: Session.getEffectiveUser().getEmail() || Session.getActiveUser().getEmail() || "configured"
    });
  }

  if (action === "events") {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty("phishguard_events") || "[]";
    var events = [];
    try {
      events = JSON.parse(raw);
    } catch (err) {
      events = [];
    }
    var campaignId = e.parameter.campaignId || "";
    if (campaignId) {
      events = events.filter(function (ev) { return ev.campaignId === campaignId; });
    }
    return jsonOutput({ ok: true, events: events });
  }

  return jsonOutput({ ok: false, error: "Unknown action" });
}

function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var payload = JSON.parse(rawBody);
    var action = payload.action || "send";

    if (action === "track") {
      var props = PropertiesService.getScriptProperties();
      var existingRaw = props.getProperty("phishguard_events") || "[]";
      var list = [];
      try {
        list = JSON.parse(existingRaw);
      } catch (err) {
        list = [];
      }
      list.push({
        campaignId: payload.campaignId || "",
        recordId: payload.recordId || "",
        email: payload.email || "",
        name: payload.name || "",
        status: payload.status || "clicked",
        quizScore: payload.quizScore,
        trainingCompleted: !!payload.trainingCompleted,
        timestamp: new Date().toISOString()
      });
      if (list.length > 500) {
        list = list.slice(list.length - 500);
      }
      props.setProperty("phishguard_events", JSON.stringify(list));
      return jsonOutput({ ok: true, tracked: true });
    }

    if (action === "clear_events") {
      PropertiesService.getScriptProperties().deleteProperty("phishguard_events");
      return jsonOutput({ ok: true, cleared: true });
    }

    var to = String(payload.to || "").trim();
    var subject = String(payload.subject || "").trim();
    var htmlBody = String(payload.htmlBody || "");
    var textBody = String(payload.textBody || "");
    var senderName = String(payload.senderName || "IT Security Awareness").trim();
    var replyTo = String(payload.replyTo || "").trim();

    if (!to || !subject || (!htmlBody && !textBody)) {
      return jsonOutput({ ok: false, error: "Missing required fields (to, subject, body)" });
    }

    var options = {
      name: senderName,
      htmlBody: htmlBody || undefined
    };
    if (replyTo) {
      options.replyTo = replyTo;
    }

    var quotaBefore = MailApp.getRemainingDailyQuota();
    MailApp.sendEmail(to, subject, textBody || subject, options);
    var quotaAfter = MailApp.getRemainingDailyQuota();

    return jsonOutput({
      ok: true,
      to: to,
      remainingQuota: quotaAfter,
      quotaUsed: quotaBefore - quotaAfter,
      accountEmail: Session.getEffectiveUser().getEmail() || Session.getActiveUser().getEmail() || ""
    });
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}`;

export function loadEmailSettings(): EmailDeliverySettings {
  if (typeof window === "undefined") return DEFAULT_EMAIL_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_EMAIL_SETTINGS,
        baseUrl: window.location.origin,
      };
    }
    const parsed = JSON.parse(raw) as Partial<EmailDeliverySettings>;
    return {
      ...DEFAULT_EMAIL_SETTINGS,
      ...parsed,
      baseUrl: parsed.baseUrl?.trim() || window.location.origin,
    };
  } catch {
    return {
      ...DEFAULT_EMAIL_SETTINGS,
      baseUrl: typeof window !== "undefined" ? window.location.origin : "",
    };
  }
}

export function saveEmailSettings(settings: EmailDeliverySettings): EmailDeliverySettings {
  const normalized: EmailDeliverySettings = {
    ...settings,
    appsScriptUrl: settings.appsScriptUrl.trim(),
    apiKey: settings.apiKey.trim(),
    senderEmail: settings.senderEmail.trim(),
    senderName: settings.senderName.trim() || "IT Security Awareness",
    baseUrl:
      settings.baseUrl.trim() ||
      (typeof window !== "undefined" ? window.location.origin : ""),
    updatedAt: settings.updatedAt || new Date().toISOString(),
  };
  if (typeof window === "undefined") return normalized;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
  return normalized;
}

export async function fetchRemoteEmailSettings(): Promise<Partial<EmailDeliverySettings> | null> {
  try {
    const res = await fetch(buildApiUrl("/api/email-settings"), {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      settings?: Partial<EmailDeliverySettings> | null;
    };
    if (!data.ok || !data.settings) return null;
    return data.settings;
  } catch {
    return null;
  }
}

export async function saveRemoteEmailSettings(
  settings: EmailDeliverySettings
): Promise<boolean> {
  try {
    const trimmedKey = settings.apiKey.trim();
    const res = await fetch(buildApiUrl("/api/email-settings"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: settings.provider,
        appsScriptUrl: settings.appsScriptUrl.trim(),
        ...(trimmedKey ? { apiKey: trimmedKey } : {}),
        senderEmail: settings.senderEmail.trim(),
        senderName: settings.senderName.trim() || "IT Security Awareness",
        baseUrl: settings.baseUrl.trim(),
        updatedAt: settings.updatedAt || new Date().toISOString(),
      }),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

export async function syncEmailSettings(): Promise<EmailDeliverySettings> {
  const local = loadEmailSettings();
  const remote = await fetchRemoteEmailSettings();
  if (!remote) return local;

  const localHasUrl = Boolean(local.appsScriptUrl.trim());
  const remoteHasUrl = Boolean(remote.appsScriptUrl?.trim());
  const remoteNewer = Boolean(
    remote.updatedAt && (!local.updatedAt || remote.updatedAt >= local.updatedAt)
  );

  // Prefer remote D1 settings when local has no URL yet or remote is newer
  if ((!localHasUrl && remoteHasUrl) || remoteNewer) {
    const merged = saveEmailSettings({
      ...local,
      provider: remote.provider ?? local.provider,
      appsScriptUrl: remote.appsScriptUrl ?? local.appsScriptUrl,
      senderEmail: remote.senderEmail ?? local.senderEmail,
      senderName: remote.senderName || local.senderName,
      baseUrl: remote.baseUrl?.trim() || local.baseUrl,
      updatedAt: remote.updatedAt || local.updatedAt,
    });
    return merged;
  }

  // If local already has an Apps Script URL and remote is empty, backfill D1 quietly
  if (localHasUrl && !remoteHasUrl) {
    void saveRemoteEmailSettings(local);
  }

  return local;
}

export interface ServerEmailDefaults {
  appsScript: boolean;
  brevo: boolean;
  resend: boolean;
}

export async function fetchServerEmailDefaults(): Promise<ServerEmailDefaults> {
  try {
    const res = await fetch(buildApiUrl("/api/health"));
    if (!res.ok) return { appsScript: false, brevo: false, resend: false };
    const data = (await res.json()) as {
      ok?: boolean;
      hasServerDefaults?: Partial<ServerEmailDefaults>;
    };
    return {
      appsScript: Boolean(data.hasServerDefaults?.appsScript),
      brevo: Boolean(data.hasServerDefaults?.brevo),
      resend: Boolean(data.hasServerDefaults?.resend),
    };
  } catch {
    return { appsScript: false, brevo: false, resend: false };
  }
}

export function isEmailSettingsConfigured(
  settings: EmailDeliverySettings,
  serverDefaults?: ServerEmailDefaults
): boolean {
  if (settings.provider === "apps_script") {
    return (
      Boolean(serverDefaults?.appsScript) ||
      settings.appsScriptUrl.trim().startsWith("https://script.google.com/")
    );
  }
  if (settings.provider === "brevo") {
    return (
      (Boolean(serverDefaults?.brevo) || Boolean(settings.apiKey.trim())) &&
      Boolean(settings.senderEmail.trim())
    );
  }
  if (settings.provider === "resend") {
    return Boolean(serverDefaults?.resend) || Boolean(settings.apiKey.trim());
  }
  return false;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildTrackingQuery(
  campaignId: string,
  recipient: EmailRecipientTarget,
  extra?: Record<string, string>
): URLSearchParams {
  return new URLSearchParams({
    ...(extra ?? {}),
    campaign: campaignId,
    emp: recipient.id,
    name: recipient.name,
    email: recipient.email,
    code: recipient.employeeCode,
    dept: recipient.department,
  });
}

export function buildTrainingClickUrl(
  baseUrl: string,
  templateId: string,
  campaignId: string,
  recipient: EmailRecipientTarget,
  mode: "clicked" | "reported" = "clicked"
): string {
  const cleanOrigin = (
    baseUrl || "https://phishguard-sim-th.testsendmail.workers.dev"
  ).replace(/\/+$/, "");
  const params = buildTrackingQuery(campaignId, recipient, {
    template: templateId,
    mode,
  });
  return `${cleanOrigin}/training/?${params.toString()}`;
}

export function buildOpenPixelUrl(
  baseUrl: string,
  campaignId: string,
  recipient: EmailRecipientTarget
): string {
  const trimmedBase = baseUrl.trim().replace(/\/+$/, "");
  let cleanOrigin = DEFAULT_WORKER_API_ORIGIN;
  if (trimmedBase) {
    try {
      const parsed = new URL(trimmedBase);
      if (parsed.hostname.endsWith(".workers.dev")) {
        cleanOrigin = trimmedBase;
      } else {
        cleanOrigin = getApiOrigin() || DEFAULT_WORKER_API_ORIGIN;
      }
    } catch {
      cleanOrigin = getApiOrigin() || DEFAULT_WORKER_API_ORIGIN;
    }
  }
  const params = buildTrackingQuery(campaignId, recipient);
  return `${cleanOrigin}/api/open?${params.toString()}`;
}

export interface TemplateRenderVariables {
  subject: string;
  senderName: string;
  senderEmail: string;
  ctaLabel: string;
  ctaUrl: string;
  reportUrl: string;
  recipientName: string;
  recipientEmail?: string;
  campaignName?: string;
  bodyParagraphs: string[];
  openPixelUrl?: string;
}

export const DEFAULT_CUSTOM_HTML_STARTER = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:'Sarabun','Segoe UI',Tahoma,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
    <tr>
      <td style="background:#0f172a;padding:20px 24px;color:#ffffff;">
        <div style="font-size:16px;font-weight:700;">{{senderName}}</div>
        <div style="font-size:12px;color:#94a3b8;margin-top:4px;">{{senderEmail}}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <div style="font-size:18px;font-weight:700;color:#0f172a;margin-bottom:14px;">{{subject}}</div>
        <p style="margin:0 0 14px 0;font-size:14px;color:#475569;">เรียน คุณ{{recipientName}}</p>
        {{body}}
        <div style="margin:26px 0;text-align:center;">
          <a href="{{ctaUrl}}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 26px;border-radius:10px;">
            {{ctaLabel}}
          </a>
        </div>
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:11px;color:#64748b;">
        อ้างอิงแคมเปญ: {{campaignName}}
        <div style="margin-top:6px;">
          สงสัยว่าอีเมลนี้ไม่ปลอดภัย? <a href="{{reportUrl}}" target="_blank" rel="noopener noreferrer" style="color:#059669;font-weight:700;">คลิกรายงานอีเมลต้องสงสัย</a>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

export function renderCustomTemplateHtml(
  rawHtml: string,
  vars: TemplateRenderVariables
): string {
  const hasCtaToken = /\{\{\s*(ctaUrl|trainingUrl|link)\s*\}\}/i.test(rawHtml);
  const hasReportToken = /\{\{\s*reportUrl\s*\}\}/i.test(rawHtml);

  const paragraphsHtml = vars.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1e293b;">${escapeHtml(p)}</p>`
    )
    .join("");

  let rendered = rawHtml
    .replace(/\{\{\s*subject\s*\}\}/gi, escapeHtml(vars.subject))
    .replace(/\{\{\s*senderName\s*\}\}/gi, escapeHtml(vars.senderName))
    .replace(/\{\{\s*senderEmail\s*\}\}/gi, escapeHtml(vars.senderEmail))
    .replace(/\{\{\s*ctaLabel\s*\}\}/gi, escapeHtml(vars.ctaLabel))
    .replace(
      /\{\{\s*(ctaUrl|trainingUrl|link)\s*\}\}/gi,
      escapeHtml(vars.ctaUrl)
    )
    .replace(/\{\{\s*reportUrl\s*\}\}/gi, escapeHtml(vars.reportUrl))
    .replace(
      /\{\{\s*(recipientName|name)\s*\}\}/gi,
      escapeHtml(vars.recipientName)
    )
    .replace(
      /\{\{\s*(recipientEmail|email)\s*\}\}/gi,
      escapeHtml(vars.recipientEmail ?? "")
    )
    .replace(/\{\{\s*campaignName\s*\}\}/gi, escapeHtml(vars.campaignName ?? ""))
    .replace(/\{\{\s*(body|content)\s*\}\}/gi, paragraphsHtml);

  if (vars.openPixelUrl) {
    if (!hasCtaToken) {
      let replacedAnyAnchor = false;
      rendered = rendered.replace(
        /<a\b([^>]*?)\bhref\s*=\s*(["'])(.*?)\2([^>]*)>/gi,
        (full, before: string, quote: string, hrefVal: string, after: string) => {
          const cleanHref = hrefVal.trim();
          if (
            cleanHref.startsWith("mailto:") ||
            cleanHref.startsWith("tel:") ||
            cleanHref === vars.reportUrl
          ) {
            return full;
          }
          replacedAnyAnchor = true;
          return `<a${before}href=${quote}${escapeHtml(vars.ctaUrl)}${quote}${after}>`;
        }
      );

      if (!replacedAnyAnchor) {
        const fallbackCta = `<div style="margin:20px auto;text-align:center;"><a href="${escapeHtml(
          vars.ctaUrl
        )}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;">${escapeHtml(
          vars.ctaLabel
        )}</a></div>`;
        rendered = /<\/body>/i.test(rendered)
          ? rendered.replace(/<\/body>/i, `${fallbackCta}</body>`)
          : `${rendered}${fallbackCta}`;
      }
    }

    const reportFooter = !hasReportToken
      ? `<div style="max-width:600px;margin:12px auto 0 auto;text-align:center;font-size:11px;color:#64748b;font-family:'Sarabun',Tahoma,Arial,sans-serif;">สงสัยว่าอีเมลนี้ไม่ปลอดภัย? <a href="${escapeHtml(
          vars.reportUrl
        )}" target="_blank" rel="noopener noreferrer" style="color:#059669;font-weight:700;">คลิกรายงานอีเมลต้องสงสัย</a></div>`
      : "";
    const pixelImg = `<img src="${escapeHtml(
      vars.openPixelUrl
    )}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;" />`;
    const tailInjection = `${reportFooter}${pixelImg}`;

    rendered = /<\/body>/i.test(rendered)
      ? rendered.replace(/<\/body>/i, `${tailInjection}</body>`)
      : `${rendered}${tailInjection}`;
  }

  if (!/<html[\s>]/i.test(rendered) && !/<!doctype\s+html/i.test(rendered)) {
    rendered = `<!DOCTYPE html>
<html lang="th">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:16px;background-color:#f8fafc;font-family:'Sarabun','Segoe UI',Tahoma,Arial,sans-serif;">
${rendered}
</body>
</html>`;
  }

  return rendered;
}

export function buildPhishingEmailContent(
  template: PhishingTemplate,
  recipient: EmailRecipientTarget,
  campaign: Campaign,
  baseUrl: string
): {
  subject: string;
  htmlBody: string;
  textBody: string;
  trainingUrl: string;
} {
  const trainingUrl = buildTrainingClickUrl(
    baseUrl,
    template.id,
    campaign.id,
    recipient,
    "clicked"
  );
  const reportUrl = buildTrainingClickUrl(
    baseUrl,
    template.id,
    campaign.id,
    recipient,
    "reported"
  );
  const openPixelUrl = buildOpenPixelUrl(baseUrl, campaign.id, recipient);

  if (template.htmlContent?.trim()) {
    const htmlBody = renderCustomTemplateHtml(template.htmlContent, {
      subject: template.subject,
      senderName: template.senderName,
      senderEmail: template.senderEmail,
      ctaLabel: template.ctaLabel,
      ctaUrl: trainingUrl,
      reportUrl,
      recipientName: recipient.name,
      recipientEmail: recipient.email,
      campaignName: campaign.name,
      bodyParagraphs: template.bodyParagraphs,
      openPixelUrl,
    });

    const plainFromHtml = template.htmlContent
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const textBody = [
      `เรียน คุณ${recipient.name}`,
      "",
      ...(template.bodyParagraphs.length > 0
        ? template.bodyParagraphs
        : [plainFromHtml.slice(0, 500)]),
      "",
      `${template.ctaLabel}: ${trainingUrl}`,
      `รายงานอีเมลต้องสงสัย: ${reportUrl}`,
      "",
      `-- ${template.senderName} (${template.senderEmail})`,
    ].join("\n");

    return {
      subject: template.subject,
      htmlBody,
      textBody,
      trainingUrl,
    };
  }

  const paragraphsHtml = template.bodyParagraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:#1e293b;">${escapeHtml(p)}</p>`
    )
    .join("");

  const htmlBody = `<!DOCTYPE html>
<html lang="th">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:'Sarabun','Segoe UI',Tahoma,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:#0f172a;padding:18px 24px;color:#ffffff;">
        <div style="font-size:15px;font-weight:700;">${escapeHtml(template.senderName)}</div>
        <div style="font-size:12px;color:#94a3b8;margin-top:2px;">${escapeHtml(template.senderEmail)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 14px 0;font-size:14px;color:#475569;">เรียน คุณ${escapeHtml(recipient.name)}</p>
        ${paragraphsHtml}
        <div style="margin:26px 0;text-align:center;">
          <a href="${escapeHtml(trainingUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 24px;border-radius:8px;">
            ${escapeHtml(template.ctaLabel)}
          </a>
        </div>
        <p style="margin:18px 0 0 0;font-size:12px;color:#64748b;word-break:break-all;">
          หากปุ่มด้านบนไม่ทำงาน กรุณาคัดลอกลิงก์นี้ไปเปิดในเบราว์เซอร์:<br/>
          <a href="${escapeHtml(trainingUrl)}" style="color:#0284c7;">${escapeHtml(trainingUrl)}</a>
        </p>
      </td>
    </tr>
    <tr>
      <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 24px;font-size:11px;color:#64748b;">
        อ้างอิงแคมเปญ: ${escapeHtml(campaign.name)} · ${escapeHtml(template.isoControlRef)}
        <div style="margin-top:6px;">
          สงสัยว่าอีเมลนี้ไม่ปลอดภัย? <a href="${escapeHtml(reportUrl)}" target="_blank" rel="noopener noreferrer" style="color:#059669;font-weight:700;">คลิกรายงานอีเมลต้องสงสัย</a>
        </div>
      </td>
    </tr>
  </table>
  <img src="${escapeHtml(openPixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;" />
</body>
</html>`;

  const textBody = [
    `เรียน คุณ${recipient.name}`,
    "",
    ...template.bodyParagraphs,
    "",
    `${template.ctaLabel}: ${trainingUrl}`,
    `รายงานอีเมลต้องสงสัย: ${reportUrl}`,
    "",
    `-- ${template.senderName} (${template.senderEmail})`,
  ].join("\n");

  return {
    subject: template.subject,
    htmlBody,
    textBody,
    trainingUrl,
  };
}

export function buildSafeTestEmailContent(
  template: PhishingTemplate,
  recipient: EmailRecipientTarget,
  campaign: Campaign,
  baseUrl: string
): {
  subject: string;
  htmlBody: string;
  textBody: string;
} {
  const cleanOrigin = (
    baseUrl || "https://phishguard-sim-th.testsendmail.workers.dev"
  ).replace(/\/+$/, "");
  const trainingUrl = buildTrainingClickUrl(
    baseUrl,
    template.id,
    campaign.id,
    recipient,
    "clicked"
  );
  const reportUrl = buildTrainingClickUrl(
    baseUrl,
    template.id,
    campaign.id,
    recipient,
    "reported"
  );
  const openPixelUrl = buildOpenPixelUrl(baseUrl, campaign.id, recipient);

  const subject = `[PhishGuard TH] ทดสอบการเชื่อมต่อและติดตามผล (${new Date().toLocaleTimeString("th-TH")})`;
  const htmlBody = `<!DOCTYPE html>
<html lang="th">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:'Sarabun','Segoe UI',Tahoma,Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:24px;">
    <h2 style="margin:0 0 12px 0;font-size:18px;color:#0f172a;">ทดสอบการรับส่งและติดตามผลอีเมล</h2>
    <p style="margin:0 0 10px 0;font-size:14px;color:#334155;">เรียน คุณ${escapeHtml(recipient.name)}</p>
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#475569;">
      อีเมลฉบับนี้ส่งจาก <strong>PhishGuard TH</strong> แคมเปญ <strong>${escapeHtml(campaign.name)}</strong> เมื่อคุณเปิดอีเมล คลิกลิงก์ กรอกข้อมูลจำลอง หรือกดรายงาน ระบบจะบันทึกผลกลับไปยังแดชบอร์ดอัตโนมัติ
    </p>
    <div style="margin:20px 0;text-align:center;">
      <a href="${escapeHtml(trainingUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#0284c7;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px;">
        คลิกลิงก์เพื่อทดสอบบันทึกผล (คลิกลิงก์ / กรอกข้อมูล)
      </a>
    </div>
    <p style="margin:14px 0;text-align:center;font-size:12px;">
      หรือทดสอบ <a href="${escapeHtml(reportUrl)}" target="_blank" rel="noopener noreferrer" style="color:#059669;font-weight:700;">รายงานอีเมลต้องสงสัย (Report)</a>
    </p>
    <p style="margin:14px 0 0 0;font-size:11px;color:#64748b;word-break:break-all;">
      ลิงก์ติดตามผล: <a href="${escapeHtml(trainingUrl)}" style="color:#0284c7;">${escapeHtml(trainingUrl)}</a><br/>
      ระบบต้นทาง: <a href="${escapeHtml(cleanOrigin)}" style="color:#0284c7;">${escapeHtml(cleanOrigin)}</a>
    </p>
  </div>
  <img src="${escapeHtml(openPixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;" />
</body>
</html>`;
  const textBody = [
    `เรียน คุณ${recipient.name}`,
    "",
    `ทดสอบการรับส่งและติดตามผลจาก PhishGuard TH (แคมเปญ: ${campaign.name})`,
    `คลิกลิงก์ทดสอบและบันทึกผล: ${trainingUrl}`,
    `รายงานอีเมลต้องสงสัย: ${reportUrl}`,
    `ระบบต้นทาง: ${cleanOrigin}`,
  ].join("\n");

  return { subject, htmlBody, textBody };
}

export async function sendRealEmail(
  settings: EmailDeliverySettings,
  message: {
    to: string;
    toName?: string;
    subject: string;
    htmlBody: string;
    textBody?: string;
    replyTo?: string;
  }
): Promise<SendEmailResult> {
  try {
    const res = await fetch(buildApiUrl("/api/send-email"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: settings.provider,
        config: {
          appsScriptUrl: settings.appsScriptUrl,
          apiKey: settings.apiKey,
          senderEmail: settings.senderEmail,
          senderName: settings.senderName,
        },
        message,
      }),
    });

    if (res.status !== 404) {
      const data = (await res.json().catch(() => ({}))) as SendEmailResult;
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          error: data.error || `ส่งอีเมลไม่สำเร็จ (HTTP ${res.status})`,
        };
      }
      return data;
    }
  } catch {
    // Fall through to direct mode when /api/send-email is unavailable (e.g. next dev)
  }

  if (settings.provider === "apps_script") {
    const webhookUrl = settings.appsScriptUrl.trim();
    if (!webhookUrl.startsWith("https://script.google.com/")) {
      return {
        ok: false,
        error: "กรุณาระบุ Google Apps Script Web App URL ให้ถูกต้อง",
      };
    }

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "send",
        to: message.to,
        subject: message.subject,
        htmlBody: message.htmlBody,
        textBody: message.textBody || message.subject,
        senderName: settings.senderName || "IT Security Awareness",
        replyTo: message.replyTo || settings.senderEmail || undefined,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as SendEmailResult;
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || `Apps Script ส่งไม่สำเร็จ (HTTP ${res.status})`,
      };
    }
    return data;
  }

  return {
    ok: false,
    error:
      "ผู้ให้บริการ Brevo/Resend ต้องเรียกผ่าน Cloudflare Worker (/api/send-email) หลัง build/deploy หรือเปลี่ยนไปใช้ Google Apps Script ที่ใช้งานได้ทั้งในเครื่องและบน Cloud",
  };
}

export async function pingAppsScript(webhookUrl: string): Promise<{
  ok: boolean;
  remainingQuota?: number;
  accountEmail?: string;
  error?: string;
}> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl.startsWith("https://script.google.com/")) {
    return {
      ok: false,
      error: "URL ต้องขึ้นต้นด้วย https://script.google.com/",
    };
  }

  try {
    const res = await fetch(
      buildApiUrl(
        `/api/apps-script?action=ping&webhookUrl=${encodeURIComponent(cleanUrl)}`
      )
    );
    if (res.status !== 404) {
      return (await res.json()) as {
        ok: boolean;
        remainingQuota?: number;
        accountEmail?: string;
        error?: string;
      };
    }
  } catch {
    // Fallback to direct fetch in local dev
  }

  const target = new URL(cleanUrl);
  target.searchParams.set("action", "ping");
  const res = await fetch(target.toString());
  return (await res.json()) as {
    ok: boolean;
    remainingQuota?: number;
    accountEmail?: string;
    error?: string;
  };
}

export async function fetchTrackedEvents(
  webhookUrl: string,
  campaignId?: string
): Promise<{ ok: boolean; events: ExternalTrackingEvent[]; error?: string }> {
  const cleanUrl = webhookUrl.trim();
  if (cleanUrl && !cleanUrl.startsWith("https://script.google.com/")) {
    return { ok: false, events: [], error: "URL ของ Apps Script ไม่ถูกต้อง" };
  }

  try {
    const params = new URLSearchParams({
      action: "events",
    });
    if (cleanUrl) params.set("webhookUrl", cleanUrl);
    if (campaignId) params.set("campaignId", campaignId);
    const res = await fetch(
      buildApiUrl(`/api/apps-script?${params.toString()}`)
    );
    if (res.status !== 404) {
      const data = (await res.json()) as {
        ok?: boolean;
        events?: ExternalTrackingEvent[];
        error?: string;
      };
      return {
        ok: Boolean(data.ok),
        events: Array.isArray(data.events) ? data.events : [],
        error: data.error,
      };
    }
  } catch {
    // Fallback to direct fetch
  }

  if (!cleanUrl) {
    return { ok: false, events: [], error: "ยังไม่ได้ตั้งค่า Apps Script URL" };
  }

  const target = new URL(cleanUrl);
  target.searchParams.set("action", "events");
  if (campaignId) target.searchParams.set("campaignId", campaignId);
  const res = await fetch(target.toString());
  const data = (await res.json()) as {
    ok?: boolean;
    events?: ExternalTrackingEvent[];
    error?: string;
  };
  return {
    ok: Boolean(data.ok),
    events: Array.isArray(data.events) ? data.events : [],
    error: data.error,
  };
}

export async function fetchWorkerEvents(
  campaignId?: string
): Promise<{ ok: boolean; events: ExternalTrackingEvent[]; error?: string }> {
  try {
    const params = new URLSearchParams();
    if (campaignId) params.set("campaignId", campaignId);
    const qs = params.toString();
    const res = await fetch(
      buildApiUrl(`/api/events${qs ? `?${qs}` : ""}`),
      {
        cache: "no-store",
      }
    );
    if (!res.ok) {
      return { ok: false, events: [] };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      events?: ExternalTrackingEvent[];
      error?: string;
    };
    return {
      ok: Boolean(data.ok),
      events: Array.isArray(data.events) ? data.events : [],
      error: data.error,
    };
  } catch {
    return { ok: false, events: [] };
  }
}

export async function clearWorkerEvents(params?: {
  campaignId?: string;
  recordId?: string;
}): Promise<void> {
  await fetch(buildApiUrl("/api/events/clear"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params ?? {}),
  }).catch(() => null);
}

export async function fetchUnopenedLogs(
  campaignId?: string
): Promise<{ ok: boolean; logs: UnopenedEmailLog[]; error?: string }> {
  try {
    const params = new URLSearchParams();
    if (campaignId) params.set("campaignId", campaignId);
    const qs = params.toString();
    const res = await fetch(
      buildApiUrl(`/api/unopened-logs${qs ? `?${qs}` : ""}`),
      {
        cache: "no-store",
      }
    );
    if (!res.ok) {
      return { ok: false, logs: [] };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      logs?: UnopenedEmailLog[];
      error?: string;
    };
    return {
      ok: Boolean(data.ok),
      logs: Array.isArray(data.logs) ? data.logs : [],
      error: data.error,
    };
  } catch {
    return { ok: false, logs: [] };
  }
}

export async function clearUnopenedLogsApi(params?: {
  campaignId?: string;
  id?: string;
}): Promise<void> {
  await fetch(buildApiUrl("/api/unopened-logs/clear"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params ?? {}),
  }).catch(() => null);
}

export async function sendTrackingBeacon(
  event: Omit<ExternalTrackingEvent, "timestamp">,
  appsScriptUrl?: string
): Promise<void> {
  const payload = JSON.stringify({
    action: "track",
    ...event,
  });

  await Promise.all([
    fetch(buildApiUrl("/api/track"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => null),
    appsScriptUrl && appsScriptUrl.startsWith("https://script.google.com/")
      ? fetch(appsScriptUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: payload,
        }).catch(() => null)
      : Promise.resolve(null),
  ]);
}

export function downloadEmlFile(params: {
  fromName: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  htmlBody: string;
  filename?: string;
}): void {
  const emlContent = [
    `From: "${params.fromName.replace(/"/g, "")}" <${params.fromEmail}>`,
    `To: ${params.toEmail}`,
    `Subject: ${params.subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "",
    params.htmlBody,
  ].join("\r\n");

  const blob = new Blob([emlContent], { type: "message/rfc822;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = params.filename || `phishing-sim-${Date.now()}.eml`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildMailtoHref(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const q = new URLSearchParams({
    subject: params.subject,
    body: params.body,
  });
  return `mailto:${encodeURIComponent(params.to)}?${q.toString()}`;
}
