interface AssetsFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<{ success: boolean }>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface WorkerEnv {
  ASSETS: AssetsFetcher;
  DB?: D1Database;
  GAS_WEBHOOK_URL?: string;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  DEFAULT_FROM_EMAIL?: string;
  DEFAULT_FROM_NAME?: string;
}

type ProviderType = "apps_script" | "brevo" | "resend";

interface SendEmailBody {
  provider: ProviderType;
  config?: {
    appsScriptUrl?: string;
    apiKey?: string;
    senderEmail?: string;
    senderName?: string;
  };
  message: {
    to: string;
    toName?: string;
    subject: string;
    htmlBody: string;
    textBody?: string;
    replyTo?: string;
  };
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
    },
  });
}

async function handleSendEmail(request: Request, env: WorkerEnv): Promise<Response> {
  let body: SendEmailBody;
  try {
    body = (await request.json()) as SendEmailBody;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON payload" }, 400);
  }

  const provider = body.provider;
  const msg = body.message;
  if (!msg?.to || !msg?.subject || !msg?.htmlBody) {
    return jsonResponse(
      { ok: false, error: "ข้อมูลอีเมลไม่ครบถ้วน (ต้องระบุผู้รับ หัวข้อ และเนื้อหา)" },
      400
    );
  }

  const senderName =
    body.config?.senderName?.trim() ||
    env.DEFAULT_FROM_NAME ||
    "IT Security Awareness";
  const senderEmail =
    body.config?.senderEmail?.trim() || env.DEFAULT_FROM_EMAIL || "";

  if (provider === "apps_script") {
    const saved = env.DB ? await getSavedEmailSettings(env.DB) : null;
    const webhookUrl =
      body.config?.appsScriptUrl?.trim() ||
      saved?.appsScriptUrl ||
      env.GAS_WEBHOOK_URL ||
      "";
    if (!webhookUrl || !webhookUrl.startsWith("https://script.google.com/")) {
      return jsonResponse(
        {
          ok: false,
          error:
            "กรุณาระบุ Google Apps Script Web App URL ที่ขึ้นต้นด้วย https://script.google.com/",
        },
        400
      );
    }

    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "send",
        to: msg.to,
        subject: msg.subject,
        htmlBody: msg.htmlBody,
        textBody: msg.textBody || msg.subject,
        senderName,
        replyTo: msg.replyTo || senderEmail || undefined,
      }),
      redirect: "follow",
    });

    const rawText = await res.text();
    try {
      const parsed = JSON.parse(rawText) as {
        ok?: boolean;
        error?: string;
        remainingQuota?: number;
        accountEmail?: string;
      };
      if (!res.ok || !parsed.ok) {
        return jsonResponse(
          {
            ok: false,
            error: parsed.error || `Apps Script error (HTTP ${res.status})`,
          },
          502
        );
      }
      return jsonResponse({
        ok: true,
        provider: "apps_script",
        remainingQuota: parsed.remainingQuota,
        accountEmail: parsed.accountEmail,
      });
    } catch {
      return jsonResponse(
        {
          ok: false,
          error:
            "ไม่สามารถอ่านผลตอบกลับจาก Google Apps Script ได้ กรุณาตรวจสอบสิทธิ์ Web App (Who has access: Anyone)",
        },
        502
      );
    }
  }

  if (provider === "brevo") {
    const saved = env.DB ? await getSavedEmailSettings(env.DB) : null;
    const apiKey =
      body.config?.apiKey?.trim() ||
      (saved?.provider === "brevo" ? saved.apiKey : "") ||
      env.BREVO_API_KEY ||
      "";
    if (!apiKey) {
      return jsonResponse({ ok: false, error: "กรุณาระบุ Brevo API Key" }, 400);
    }
    if (!senderEmail) {
      return jsonResponse(
        { ok: false, error: "กรุณาระบุอีเมลผู้ส่ง (Sender Email) ที่ยืนยันไว้ใน Brevo" },
        400
      );
    }

    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": apiKey,
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: msg.to, name: msg.toName || msg.to }],
        subject: msg.subject,
        htmlContent: msg.htmlBody,
        textContent: msg.textBody || msg.subject,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      messageId?: string;
    };
    if (!res.ok) {
      return jsonResponse(
        {
          ok: false,
          error: data.message || `Brevo API error (HTTP ${res.status})`,
        },
        res.status
      );
    }
    return jsonResponse({ ok: true, provider: "brevo", id: data.messageId });
  }

  if (provider === "resend") {
    const saved = env.DB ? await getSavedEmailSettings(env.DB) : null;
    const apiKey =
      body.config?.apiKey?.trim() ||
      (saved?.provider === "resend" ? saved.apiKey : "") ||
      env.RESEND_API_KEY ||
      "";
    if (!apiKey) {
      return jsonResponse({ ok: false, error: "กรุณาระบุ Resend API Key" }, 400);
    }
    const fromAddress = senderEmail || "onboarding@resend.dev";

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${senderName} <${fromAddress}>`,
        to: [msg.to],
        subject: msg.subject,
        html: msg.htmlBody,
        text: msg.textBody || msg.subject,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
    };
    if (!res.ok) {
      return jsonResponse(
        {
          ok: false,
          error: data.message || `Resend API error (HTTP ${res.status})`,
        },
        res.status
      );
    }
    return jsonResponse({ ok: true, provider: "resend", id: data.id });
  }

  return jsonResponse({ ok: false, error: "Unsupported email provider" }, 400);
}

async function handleAppsScriptProxyGet(
  url: URL,
  env: WorkerEnv
): Promise<Response> {
  const saved = env.DB ? await getSavedEmailSettings(env.DB) : null;
  const webhookUrl =
    url.searchParams.get("webhookUrl")?.trim() ||
    saved?.appsScriptUrl ||
    env.GAS_WEBHOOK_URL ||
    "";
  const action = url.searchParams.get("action") || "ping";
  if (!webhookUrl || !webhookUrl.startsWith("https://script.google.com/")) {
    return jsonResponse(
      { ok: false, error: "กรุณาระบุ Google Apps Script Web App URL" },
      400
    );
  }

  const target = new URL(webhookUrl);
  target.searchParams.set("action", action);
  const campaignId = url.searchParams.get("campaignId");
  if (campaignId) target.searchParams.set("campaignId", campaignId);

  const res = await fetch(target.toString(), { redirect: "follow" });
  const raw = await res.text();
  try {
    return jsonResponse(JSON.parse(raw), res.ok ? 200 : 502);
  } catch {
    return jsonResponse(
      { ok: false, error: "Apps Script response is not valid JSON" },
      502
    );
  }
}

const TRANSPARENT_GIF_BYTES = Uint8Array.from([
  71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255, 33,
  249, 4, 1, 0, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59,
]);

type TelemetryEventStatus =
  | "not_opened"
  | "unopened_expired"
  | "opened"
  | "clicked"
  | "form_interacted"
  | "reported";

const ALLOWED_TRACK_STATUSES = new Set<TelemetryEventStatus>([
  "not_opened",
  "unopened_expired",
  "opened",
  "clicked",
  "form_interacted",
  "reported",
]);

interface TelemetryEventInput {
  campaignId: string;
  recordId?: string;
  email?: string;
  name?: string;
  employeeCode?: string;
  department?: string;
  status: TelemetryEventStatus;
  sentAt?: string;
  openDeadlineAt?: string;
  quizScore?: number;
  trainingCompleted?: boolean;
}

let schemaInitialized = false;

async function ensureTelemetryTable(db: D1Database): Promise<void> {
  if (schemaInitialized) return;
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS telemetry_events (id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id TEXT NOT NULL, record_id TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', employee_code TEXT NOT NULL DEFAULT '', department TEXT NOT NULL DEFAULT 'Operations', status TEXT NOT NULL, sent_at TEXT NOT NULL DEFAULT '', open_deadline_at TEXT NOT NULL DEFAULT '', quiz_score INTEGER, training_completed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)"
    )
    .run();

  await db
    .prepare(
      "ALTER TABLE telemetry_events ADD COLUMN sent_at TEXT NOT NULL DEFAULT ''"
    )
    .run()
    .catch(() => null);

  await db
    .prepare(
      "ALTER TABLE telemetry_events ADD COLUMN open_deadline_at TEXT NOT NULL DEFAULT ''"
    )
    .run()
    .catch(() => null);

  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS unopened_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id TEXT NOT NULL, record_id TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', employee_code TEXT NOT NULL DEFAULT '', department TEXT NOT NULL DEFAULT 'Operations', sent_at TEXT NOT NULL DEFAULT '', deadline_at TEXT NOT NULL DEFAULT '', logged_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'unopened_expired', UNIQUE(campaign_id, record_id, email))"
    )
    .run();

  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS email_settings (id INTEGER PRIMARY KEY CHECK (id = 1), provider TEXT NOT NULL DEFAULT 'apps_script', apps_script_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', sender_email TEXT NOT NULL DEFAULT '', sender_name TEXT NOT NULL DEFAULT 'IT Security Awareness', base_url TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '')"
    )
    .run();

  await db
    .prepare(
      "ALTER TABLE email_settings ADD COLUMN api_key TEXT NOT NULL DEFAULT ''"
    )
    .run()
    .catch(() => null);

  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS app_state (state_key TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at TEXT NOT NULL)"
    )
    .run();

  schemaInitialized = true;
}

type AppStateKey =
  | "templates"
  | "campaigns"
  | "recipients"
  | "users"
  | "telemetry";

const ALL_STATE_KEYS: AppStateKey[] = [
  "templates",
  "campaigns",
  "recipients",
  "users",
  "telemetry",
];

const ALLOWED_STATE_KEYS = new Set<AppStateKey>(ALL_STATE_KEYS);

async function handleGetAppState(url: URL, env: WorkerEnv): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ ok: true, state: {}, updatedAt: {}, storage: "none" });
  }

  try {
    await ensureTelemetryTable(env.DB);
    const singleKey = url.searchParams.get("key")?.trim();
    const multiKeys = url.searchParams.get("keys")?.trim();
    const requestedKeys: AppStateKey[] = [];

    if (singleKey && ALLOWED_STATE_KEYS.has(singleKey as AppStateKey)) {
      requestedKeys.push(singleKey as AppStateKey);
    } else if (multiKeys) {
      for (const part of multiKeys.split(",")) {
        const trimmed = part.trim() as AppStateKey;
        if (ALLOWED_STATE_KEYS.has(trimmed)) {
          requestedKeys.push(trimmed);
        }
      }
    } else {
      requestedKeys.push(...ALL_STATE_KEYS);
    }

    const { results } = await env.DB.prepare(
      "SELECT state_key, payload, updated_at FROM app_state"
    ).all<{
      state_key: string;
      payload: string;
      updated_at: string;
    }>();

    const rowsByKey = new Map<string, { payload: string; updatedAt: string }>();
    for (const row of results ?? []) {
      rowsByKey.set(row.state_key, {
        payload: row.payload,
        updatedAt: row.updated_at,
      });
    }

    const state: Partial<Record<AppStateKey, unknown[] | null>> = {};
    const updatedAt: Partial<Record<AppStateKey, string>> = {};

    for (const key of requestedKeys) {
      const entry = rowsByKey.get(key);
      if (!entry) {
        state[key] = null;
        continue;
      }
      try {
        const parsed = JSON.parse(entry.payload) as unknown;
        state[key] = Array.isArray(parsed) ? parsed : null;
        if (entry.updatedAt) {
          updatedAt[key] = entry.updatedAt;
        }
      } catch {
        state[key] = null;
      }
    }

    return jsonResponse({ ok: true, state, updatedAt });
  } catch {
    return jsonResponse(
      { ok: false, error: "Failed to read app state from D1" },
      500
    );
  }
}

async function handleSaveAppState(
  request: Request,
  env: WorkerEnv
): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ ok: true, savedKeys: [], storage: "none" });
  }

  const body = (await request.json().catch(() => null)) as {
    key?: string;
    data?: unknown;
    updates?: Record<string, unknown>;
  } | null;

  if (!body) {
    return jsonResponse({ ok: false, error: "Invalid JSON payload" }, 400);
  }

  const entries: Array<{ key: AppStateKey; data: unknown[] }> = [];

  if (body.key !== undefined) {
    if (!ALLOWED_STATE_KEYS.has(body.key as AppStateKey)) {
      return jsonResponse({ ok: false, error: "Invalid state key" }, 400);
    }
    if (!Array.isArray(body.data)) {
      return jsonResponse(
        { ok: false, error: "State data must be an array" },
        400
      );
    }
    entries.push({ key: body.key as AppStateKey, data: body.data });
  }

  if (body.updates && typeof body.updates === "object") {
    for (const [k, v] of Object.entries(body.updates)) {
      if (!ALLOWED_STATE_KEYS.has(k as AppStateKey) || !Array.isArray(v)) {
        return jsonResponse(
          { ok: false, error: `Invalid state update for key: ${k}` },
          400
        );
      }
      entries.push({ key: k as AppStateKey, data: v });
    }
  }

  if (entries.length === 0) {
    return jsonResponse(
      { ok: false, error: "No state entries provided" },
      400
    );
  }

  try {
    await ensureTelemetryTable(env.DB);
    const nowIso = new Date().toISOString();
    const savedKeys: AppStateKey[] = [];

    for (const entry of entries) {
      await env.DB.prepare(
        `INSERT INTO app_state (state_key, payload, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(state_key) DO UPDATE SET
           payload = excluded.payload,
           updated_at = excluded.updated_at`
      )
        .bind(entry.key, JSON.stringify(entry.data), nowIso)
        .run();
      savedKeys.push(entry.key);
    }

    return jsonResponse({ ok: true, savedKeys, updatedAt: nowIso });
  } catch {
    return jsonResponse(
      { ok: false, error: "Failed to save app state to D1" },
      500
    );
  }
}

interface StoredEmailSettings {
  provider: ProviderType;
  appsScriptUrl: string;
  apiKey?: string;
  senderEmail: string;
  senderName: string;
  baseUrl: string;
  updatedAt: string;
}

async function getSavedEmailSettings(
  db: D1Database
): Promise<StoredEmailSettings | null> {
  try {
    await ensureTelemetryTable(db);
    const { results } = await db
      .prepare(
        "SELECT provider, apps_script_url, api_key, sender_email, sender_name, base_url, updated_at FROM email_settings WHERE id = 1 LIMIT 1"
      )
      .all<{
        provider: string;
        apps_script_url: string;
        api_key: string;
        sender_email: string;
        sender_name: string;
        base_url: string;
        updated_at: string;
      }>();
    const row = results?.[0];
    if (!row) return null;
    const provider: ProviderType =
      row.provider === "brevo" || row.provider === "resend"
        ? row.provider
        : "apps_script";
    return {
      provider,
      appsScriptUrl: row.apps_script_url || "",
      apiKey: row.api_key || "",
      senderEmail: row.sender_email || "",
      senderName: row.sender_name || "IT Security Awareness",
      baseUrl: row.base_url || "",
      updatedAt: row.updated_at || "",
    };
  } catch {
    return null;
  }
}

function toPublicEmailSettings(s: StoredEmailSettings | null) {
  if (!s) return null;
  return {
    provider: s.provider,
    appsScriptUrl: s.appsScriptUrl,
    hasSavedApiKey: Boolean(s.apiKey),
    senderEmail: s.senderEmail,
    senderName: s.senderName,
    baseUrl: s.baseUrl,
    updatedAt: s.updatedAt,
  };
}

async function saveEmailSettingsToDb(
  db: D1Database,
  input: StoredEmailSettings
): Promise<StoredEmailSettings> {
  await ensureTelemetryTable(db);
  const existing = await getSavedEmailSettings(db);
  const nextApiKey =
    input.apiKey !== undefined ? input.apiKey : existing?.apiKey ?? "";
  await db
    .prepare(
      `INSERT INTO email_settings (id, provider, apps_script_url, api_key, sender_email, sender_name, base_url, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         provider = excluded.provider,
         apps_script_url = excluded.apps_script_url,
         api_key = excluded.api_key,
         sender_email = excluded.sender_email,
         sender_name = excluded.sender_name,
         base_url = excluded.base_url,
         updated_at = excluded.updated_at`
    )
    .bind(
      input.provider,
      input.appsScriptUrl,
      nextApiKey,
      input.senderEmail,
      input.senderName,
      input.baseUrl,
      input.updatedAt
    )
    .run();
  return { ...input, apiKey: nextApiKey };
}

async function processExpiredUnopenedEmails(env: WorkerEnv): Promise<number> {
  if (!env.DB) return 0;
  try {
    await ensureTelemetryTable(env.DB);
    const nowIso = new Date().toISOString();

    const { results } = await env.DB.prepare(
      `SELECT t.campaign_id, t.record_id, t.email, t.name, t.employee_code, t.department, t.sent_at, t.open_deadline_at, t.created_at
       FROM telemetry_events t
       WHERE t.status = 'not_opened'
         AND t.open_deadline_at != ''
         AND t.open_deadline_at <= ?
         AND NOT EXISTS (
           SELECT 1 FROM telemetry_events newer
           WHERE newer.campaign_id = t.campaign_id
             AND newer.status = 'not_opened'
             AND newer.id > t.id
             AND (
               (t.record_id != '' AND newer.record_id = t.record_id)
               OR (t.email != '' AND lower(newer.email) = lower(t.email))
             )
         )
         AND NOT EXISTS (
           SELECT 1 FROM telemetry_events e
           WHERE e.campaign_id = t.campaign_id
             AND e.status IN ('opened', 'clicked', 'form_interacted', 'reported', 'unopened_expired')
             AND e.created_at >= COALESCE(NULLIF(t.sent_at, ''), t.created_at)
             AND (
               (t.record_id != '' AND e.record_id = t.record_id)
               OR (t.email != '' AND lower(e.email) = lower(t.email))
             )
         )
       ORDER BY t.id DESC
       LIMIT 500`
    )
      .bind(nowIso)
      .all<{
        campaign_id: string;
        record_id: string;
        email: string;
        name: string;
        employee_code: string;
        department: string;
        sent_at: string;
        open_deadline_at: string;
        created_at: string;
      }>();

    const candidates = results ?? [];
    if (candidates.length === 0) return 0;

    const seen = new Set<string>();
    let processed = 0;

    for (const row of candidates) {
      const dedupeKey = `${row.campaign_id}::${row.record_id}::${row.email.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const sentAt = row.sent_at || row.created_at;
      const deadlineAt = row.open_deadline_at;

      await env.DB.prepare(
        `INSERT INTO unopened_logs (campaign_id, record_id, email, name, employee_code, department, sent_at, deadline_at, logged_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unopened_expired')
         ON CONFLICT(campaign_id, record_id, email) DO UPDATE SET
           name = excluded.name,
           employee_code = excluded.employee_code,
           department = excluded.department,
           sent_at = excluded.sent_at,
           deadline_at = excluded.deadline_at,
           logged_at = excluded.logged_at,
           status = 'unopened_expired'`
      )
        .bind(
          row.campaign_id,
          row.record_id,
          row.email,
          row.name,
          row.employee_code,
          row.department || "Operations",
          sentAt,
          deadlineAt,
          nowIso
        )
        .run();

      await env.DB.prepare(
        "INSERT INTO telemetry_events (campaign_id, record_id, email, name, employee_code, department, status, sent_at, open_deadline_at, quiz_score, training_completed, created_at) VALUES (?, ?, ?, ?, ?, ?, 'unopened_expired', ?, ?, NULL, 0, ?)"
      )
        .bind(
          row.campaign_id,
          row.record_id,
          row.email,
          row.name,
          row.employee_code,
          row.department || "Operations",
          sentAt,
          deadlineAt,
          nowIso
        )
        .run();

      processed += 1;
    }

    return processed;
  } catch {
    return 0;
  }
}

async function recordTelemetryEvent(
  env: WorkerEnv,
  input: TelemetryEventInput
): Promise<boolean> {
  if (!input.campaignId || !ALLOWED_TRACK_STATUSES.has(input.status)) {
    return false;
  }

  const nowIso = new Date().toISOString();
  const sentAt = input.sentAt || (input.status === "not_opened" ? nowIso : "");
  const openDeadlineAt = input.openDeadlineAt || "";
  let stored = false;

  if (env.DB) {
    try {
      await ensureTelemetryTable(env.DB);
      await env.DB.prepare(
        "INSERT INTO telemetry_events (campaign_id, record_id, email, name, employee_code, department, status, sent_at, open_deadline_at, quiz_score, training_completed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      )
        .bind(
          input.campaignId,
          input.recordId ?? "",
          input.email ?? "",
          input.name ?? "",
          input.employeeCode ?? "",
          input.department ?? "Operations",
          input.status,
          sentAt,
          openDeadlineAt,
          input.quizScore ?? null,
          input.trainingCompleted ? 1 : 0,
          nowIso
        )
        .run();

      if (input.status === "unopened_expired") {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO unopened_logs (campaign_id, record_id, email, name, employee_code, department, sent_at, deadline_at, logged_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'unopened_expired')"
        )
          .bind(
            input.campaignId,
            input.recordId ?? "",
            input.email ?? "",
            input.name ?? "",
            input.employeeCode ?? "",
            input.department ?? "Operations",
            sentAt || nowIso,
            openDeadlineAt || nowIso,
            nowIso
          )
          .run();
      }
      stored = true;
    } catch {
      // Fall through if D1 write fails
    }
  }

  const savedSettings = env.DB ? await getSavedEmailSettings(env.DB) : null;
  const gasWebhookUrl = env.GAS_WEBHOOK_URL || savedSettings?.appsScriptUrl || "";
  if (gasWebhookUrl) {
    await fetch(gasWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "track",
        ...input,
      }),
      redirect: "follow",
    }).catch(() => null);
  }

  return stored;
}

async function handleGetEvents(url: URL, env: WorkerEnv): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ ok: true, events: [], storage: "none" });
  }

  try {
    await ensureTelemetryTable(env.DB);
    await processExpiredUnopenedEmails(env);
    const campaignId = url.searchParams.get("campaignId")?.trim() || "";
    const stmt = campaignId
      ? env.DB.prepare(
          "SELECT campaign_id, record_id, email, name, employee_code, department, status, sent_at, open_deadline_at, quiz_score, training_completed, created_at FROM telemetry_events WHERE campaign_id = ? ORDER BY id DESC LIMIT 1000"
        ).bind(campaignId)
      : env.DB.prepare(
          "SELECT campaign_id, record_id, email, name, employee_code, department, status, sent_at, open_deadline_at, quiz_score, training_completed, created_at FROM telemetry_events ORDER BY id DESC LIMIT 1000"
        );

    const { results } = await stmt.all<{
      campaign_id: string;
      record_id: string;
      email: string;
      name: string;
      employee_code: string;
      department: string;
      status: TelemetryEventStatus;
      sent_at: string;
      open_deadline_at: string;
      quiz_score: number | null;
      training_completed: number;
      created_at: string;
    }>();

    const events = (results ?? []).reverse().map((row) => ({
      campaignId: row.campaign_id,
      recordId: row.record_id,
      email: row.email,
      name: row.name || undefined,
      employeeCode: row.employee_code || undefined,
      department: row.department || undefined,
      status: row.status,
      sentAt: row.sent_at || undefined,
      openDeadlineAt: row.open_deadline_at || undefined,
      quizScore: row.quiz_score ?? undefined,
      trainingCompleted: Boolean(row.training_completed),
      timestamp: row.created_at,
    }));

    return jsonResponse({ ok: true, events });
  } catch {
    return jsonResponse({ ok: false, events: [], error: "D1 query failed" }, 500);
  }
}

async function handleGetUnopenedLogs(url: URL, env: WorkerEnv): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ ok: true, logs: [], storage: "none" });
  }

  try {
    await ensureTelemetryTable(env.DB);
    await processExpiredUnopenedEmails(env);
    const campaignId = url.searchParams.get("campaignId")?.trim() || "";
    const stmt = campaignId
      ? env.DB.prepare(
          "SELECT id, campaign_id, record_id, email, name, employee_code, department, sent_at, deadline_at, logged_at, status FROM unopened_logs WHERE campaign_id = ? ORDER BY id DESC LIMIT 1000"
        ).bind(campaignId)
      : env.DB.prepare(
          "SELECT id, campaign_id, record_id, email, name, employee_code, department, sent_at, deadline_at, logged_at, status FROM unopened_logs ORDER BY id DESC LIMIT 1000"
        );

    const { results } = await stmt.all<{
      id: number;
      campaign_id: string;
      record_id: string;
      email: string;
      name: string;
      employee_code: string;
      department: string;
      sent_at: string;
      deadline_at: string;
      logged_at: string;
      status: string;
    }>();

    const logs = (results ?? []).map((row) => ({
      id: String(row.id),
      campaignId: row.campaign_id,
      recordId: row.record_id,
      email: row.email,
      name: row.name || row.email || "-",
      employeeCode: row.employee_code || "EXT",
      department: row.department || "Operations",
      sentAt: row.sent_at,
      deadlineAt: row.deadline_at,
      loggedAt: row.logged_at,
      status: "unopened_expired" as const,
    }));

    return jsonResponse({ ok: true, logs });
  } catch {
    return jsonResponse({ ok: false, logs: [], error: "D1 query failed" }, 500);
  }
}

const workerHandler = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const pathname =
      url.pathname.startsWith("/api/") && url.pathname.length > 5
        ? url.pathname.replace(/\/+$/, "")
        : url.pathname;

    if (pathname.startsWith("/api/") && request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }));
    }

    if (pathname === "/api/health" && request.method === "GET") {
      const saved = env.DB ? await getSavedEmailSettings(env.DB) : null;
      return jsonResponse({
        ok: true,
        hasTelemetryDb: Boolean(env.DB),
        stateStorage: Boolean(env.DB),
        hasServerDefaults: {
          appsScript: Boolean(env.GAS_WEBHOOK_URL || saved?.appsScriptUrl),
          brevo: Boolean(
            env.BREVO_API_KEY || (saved?.provider === "brevo" && saved?.apiKey)
          ),
          resend: Boolean(
            env.RESEND_API_KEY || (saved?.provider === "resend" && saved?.apiKey)
          ),
        },
      });
    }

    if (pathname === "/api/state" && request.method === "GET") {
      return handleGetAppState(url, env);
    }

    if (pathname === "/api/state" && request.method === "POST") {
      return handleSaveAppState(request, env);
    }

    if (pathname === "/api/email-settings" && request.method === "GET") {
      if (!env.DB) {
        return jsonResponse({ ok: true, settings: null, storage: "none" });
      }
      const settings = await getSavedEmailSettings(env.DB);
      return jsonResponse({
        ok: true,
        settings: toPublicEmailSettings(settings),
      });
    }

    if (pathname === "/api/email-settings" && request.method === "POST") {
      if (!env.DB) {
        return jsonResponse(
          { ok: true, settings: null, storage: "none" },
          200
        );
      }
      const payload = (await request.json().catch(() => null)) as Partial<StoredEmailSettings> | null;
      if (!payload) {
        return jsonResponse({ ok: false, error: "Invalid JSON payload" }, 400);
      }
      const provider: ProviderType =
        payload.provider === "brevo" || payload.provider === "resend"
          ? payload.provider
          : "apps_script";
      const appsScriptUrl = String(payload.appsScriptUrl ?? "").trim();
      if (
        appsScriptUrl &&
        !appsScriptUrl.startsWith("https://script.google.com/")
      ) {
        return jsonResponse(
          {
            ok: false,
            error: "Google Apps Script URL ต้องขึ้นต้นด้วย https://script.google.com/",
          },
          400
        );
      }
      const saved = await saveEmailSettingsToDb(env.DB, {
        provider,
        appsScriptUrl,
        apiKey:
          typeof payload.apiKey === "string" ? payload.apiKey.trim() : undefined,
        senderEmail: String(payload.senderEmail ?? "").trim(),
        senderName:
          String(payload.senderName ?? "").trim() || "IT Security Awareness",
        baseUrl: String(payload.baseUrl ?? "").trim(),
        updatedAt:
          String(payload.updatedAt ?? "").trim() || new Date().toISOString(),
      });
      return jsonResponse({
        ok: true,
        settings: toPublicEmailSettings(saved),
      });
    }

    if (pathname === "/api/send-email" && request.method === "POST") {
      return handleSendEmail(request, env);
    }

    if (pathname === "/api/apps-script" && request.method === "GET") {
      return handleAppsScriptProxyGet(url, env);
    }

    if (pathname === "/api/open" && request.method === "GET") {
      const campaignId = url.searchParams.get("campaign")?.trim() || "";
      const recordId = url.searchParams.get("emp")?.trim() || "";
      const email = url.searchParams.get("email")?.trim() || "";
      const name = url.searchParams.get("name")?.trim() || "";
      const employeeCode = url.searchParams.get("code")?.trim() || "";
      const department = url.searchParams.get("dept")?.trim() || "Operations";

      if (campaignId && (recordId || email)) {
        await recordTelemetryEvent(env, {
          campaignId,
          recordId,
          email,
          name,
          employeeCode,
          department,
          status: "opened",
        });
      }

      return withCors(
        new Response(TRANSPARENT_GIF_BYTES, {
          status: 200,
          headers: {
            "Content-Type": "image/gif",
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
          },
        })
      );
    }

    if (pathname === "/api/events" && request.method === "GET") {
      return handleGetEvents(url, env);
    }

    if (pathname === "/api/unopened-logs" && request.method === "GET") {
      return handleGetUnopenedLogs(url, env);
    }

    if (pathname === "/api/unopened-logs/clear" && request.method === "POST") {
      if (!env.DB) {
        return jsonResponse({ ok: true, cleared: true });
      }
      try {
        await ensureTelemetryTable(env.DB);
        const body = (await request.json().catch(() => ({}))) as {
          campaignId?: string;
          id?: string;
        };
        if (body.id) {
          await env.DB.prepare("DELETE FROM unopened_logs WHERE id = ?")
            .bind(Number(body.id) || body.id)
            .run();
        } else if (body.campaignId) {
          await env.DB.prepare("DELETE FROM unopened_logs WHERE campaign_id = ?")
            .bind(body.campaignId)
            .run();
        } else {
          await env.DB.prepare("DELETE FROM unopened_logs").run();
        }
        return jsonResponse({ ok: true, cleared: true });
      } catch {
        return jsonResponse(
          { ok: false, error: "Failed to clear unopened logs" },
          500
        );
      }
    }

    if (pathname === "/api/events/clear" && request.method === "POST") {
      if (!env.DB) {
        return jsonResponse({ ok: true, cleared: true });
      }
      try {
        await ensureTelemetryTable(env.DB);
        const body = (await request.json().catch(() => ({}))) as {
          campaignId?: string;
          recordId?: string;
        };
        if (body.recordId) {
          await env.DB.prepare("DELETE FROM telemetry_events WHERE record_id = ?")
            .bind(body.recordId)
            .run();
          await env.DB.prepare("DELETE FROM unopened_logs WHERE record_id = ?")
            .bind(body.recordId)
            .run();
        } else if (body.campaignId) {
          await env.DB.prepare("DELETE FROM telemetry_events WHERE campaign_id = ?")
            .bind(body.campaignId)
            .run();
          await env.DB.prepare("DELETE FROM unopened_logs WHERE campaign_id = ?")
            .bind(body.campaignId)
            .run();
        } else {
          await env.DB.prepare("DELETE FROM telemetry_events").run();
          await env.DB.prepare("DELETE FROM unopened_logs").run();
        }
        return jsonResponse({ ok: true, cleared: true });
      } catch {
        return jsonResponse({ ok: false, error: "Failed to clear events" }, 500);
      }
    }

    if (pathname === "/api/track" && request.method === "POST") {
      const payload = (await request.json().catch(() => null)) as Partial<TelemetryEventInput> | null;
      if (!payload?.campaignId || !payload.status) {
        return jsonResponse({ ok: false, error: "Invalid telemetry payload" }, 400);
      }
      const stored = await recordTelemetryEvent(env, {
        campaignId: payload.campaignId,
        recordId: payload.recordId,
        email: payload.email,
        name: payload.name,
        employeeCode: payload.employeeCode,
        department: payload.department,
        status: payload.status,
        sentAt: payload.sentAt,
        openDeadlineAt: payload.openDeadlineAt,
        quizScore: payload.quizScore,
        trainingCompleted: payload.trainingCompleted,
      });
      return jsonResponse({ ok: true, stored });
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(
    _event: unknown,
    env: WorkerEnv,
    ctx: { waitUntil(promise: Promise<unknown>): void }
  ): Promise<void> {
    ctx.waitUntil(processExpiredUnopenedEmails(env));
  },
};

export default workerHandler;
