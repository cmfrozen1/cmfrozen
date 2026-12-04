"use client";

import React, { useMemo, useState } from "react";
import {
  APPS_SCRIPT_CODE,
  EmailDeliverySettings,
  EmailProviderType,
  EmailRecipientTarget,
  ServerEmailDefaults,
  buildMailtoHref,
  buildPhishingEmailContent,
  buildSafeTestEmailContent,
  downloadEmlFile,
  isEmailSettingsConfigured,
  pingAppsScript,
  saveEmailSettings,
  saveRemoteEmailSettings,
  sendRealEmail,
  sendTrackingBeacon,
} from "@/lib/emailSender";
import { showSuccessAlert, showToast, showWarningAlert } from "@/lib/alerts";
import {
  Campaign,
  ImportedRecipient,
  PhishingTemplate,
  getDepartmentLabel,
  matchesTargetDepartments,
} from "@/types/simulation";

interface EmailSettingsModalProps {
  open: boolean;
  settings: EmailDeliverySettings;
  onClose: () => void;
  onSaved: (next: EmailDeliverySettings) => void;
}

export function EmailSettingsModal({
  open,
  settings,
  onClose,
  onSaved,
}: EmailSettingsModalProps) {
  const [draft, setDraft] = useState<EmailDeliverySettings>(settings);
  const [dirty, setDirty] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showScriptCode, setShowScriptCode] = useState(false);

  const effectiveDraft = dirty ? draft : settings;

  const updateDraft = (patch: Partial<EmailDeliverySettings>) => {
    setDirty(true);
    setDraft((prev) => ({ ...(dirty ? prev : settings), ...patch }));
  };

  if (!open) return null;

  const persistSettings = async (source: EmailDeliverySettings) => {
    const cleaned = saveEmailSettings({
      ...source,
      appsScriptUrl: source.appsScriptUrl.trim(),
      apiKey: source.apiKey.trim(),
      senderEmail: source.senderEmail.trim(),
      senderName: source.senderName.trim() || "IT Security Awareness",
      baseUrl:
        source.baseUrl.trim() ||
        (typeof window !== "undefined" ? window.location.origin : ""),
      updatedAt: new Date().toISOString(),
    });
    const remoteSaved = await saveRemoteEmailSettings(cleaned);
    onSaved(cleaned);
    setDraft(cleaned);
    setDirty(false);
    return { cleaned, remoteSaved };
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      showToast("คัดลอกโค้ด Google Apps Script แล้ว", "success");
    } catch {
      showToast("ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกจากช่องด้านล่าง", "warning");
      setShowScriptCode(true);
    }
  };

  const handleTestConnection = async () => {
    if (effectiveDraft.provider !== "apps_script") {
      if (!effectiveDraft.apiKey.trim()) {
        await showWarningAlert(
          "กรุณากรอก API Key",
          "ต้องระบุ API Key ก่อนทดสอบหรือบันทึกการตั้งค่า"
        );
        return;
      }
      showToast("บันทึก API Key แล้วสามารถกดส่งเมลทดสอบ 1 ฉบับได้ทันที", "info");
      return;
    }

    setTesting(true);
    try {
      const res = await pingAppsScript(effectiveDraft.appsScriptUrl);
      if (res.ok) {
        await persistSettings(effectiveDraft);
        await showSuccessAlert(
          "เชื่อมต่อและบันทึก URL สำเร็จ",
          `บันทึกลิงก์ Web App ไว้ในระบบเรียบร้อยแล้ว พร้อมส่งอีเมลฟรีผ่าน Gmail/Workspace (โควตาคงเหลือวันนี้: <strong>${res.remainingQuota ?? "-"}</strong> ฉบับ)`
        );
      } else {
        await showWarningAlert(
          "เชื่อมต่อไม่สำเร็จ",
          res.error || "กรุณาตรวจสอบ Web App URL และการตั้งค่า Who has access: Anyone"
        );
      }
    } catch {
      await showWarningAlert(
        "ไม่สามารถเชื่อมต่อได้",
        "กรุณาตรวจสอบ URL และสิทธิ์การเข้าถึง Web App ของ Google Apps Script"
      );
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = effectiveDraft.appsScriptUrl.trim();
    if (
      effectiveDraft.provider === "apps_script" &&
      trimmedUrl &&
      !trimmedUrl.startsWith("https://script.google.com/")
    ) {
      await showWarningAlert(
        "รูปแบบลิงก์ไม่ถูกต้อง",
        "Google Apps Script Web App URL ต้องขึ้นต้นด้วย https://script.google.com/ และลงท้ายด้วย /exec"
      );
      return;
    }

    setSaving(true);
    try {
      const { remoteSaved } = await persistSettings(effectiveDraft);
      showToast(
        remoteSaved
          ? "บันทึกการตั้งค่าลงเบราว์เซอร์และระบบ Cloud เรียบร้อยแล้ว"
          : "บันทึกการตั้งค่าลงเบราว์เซอร์เรียบร้อยแล้ว",
        "success"
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const providerTabs: { id: EmailProviderType; title: string; badge: string }[] =
    [
      {
        id: "apps_script",
        title: "Google Apps Script",
        badge: "ฟรี 100% แนะนำ",
      },
      {
        id: "brevo",
        title: "Brevo API",
        badge: "ฟรี 300/วัน",
      },
      {
        id: "resend",
        title: "Resend API",
        badge: "ฟรี 3,000/เดือน",
      },
    ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-envelope-circle-check text-sky-600"></i>
              <span>ตั้งค่าช่องทางส่งอีเมลจริง (ฟรี ไม่มีค่าใช้จ่าย)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              เลือกผู้ให้บริการฟรีที่ต้องการเพื่อส่งอีเมลทดสอบ Phishing Simulation ไปยัง Inbox จริง
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} noValidate className="p-6 space-y-5">
          {/* Provider Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {providerTabs.map((tab) => {
              const active = effectiveDraft.provider === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => updateDraft({ provider: tab.id })}
                  className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-sky-600 bg-sky-50"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900">{tab.title}</p>
                  <span className="mt-1 inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    {tab.badge}
                  </span>
                </button>
              );
            })}
          </div>

          {effectiveDraft.provider === "apps_script" && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-3 text-xs text-slate-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-sky-900">
                  <i className="fa-solid fa-wand-magic-sparkles mr-1.5"></i>
                  ส่งฟรีผ่านบัญชี Gmail / Google Workspace (ไม่ต้องตั้ง DNS โดเมน)
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="rounded-lg bg-sky-600 px-2.5 py-1 font-semibold text-white hover:bg-sky-700 cursor-pointer"
                  >
                    <i className="fa-regular fa-copy mr-1"></i>
                    คัดลอกโค้ด Code.gs
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowScriptCode((v) => !v)}
                    className="rounded-lg border border-sky-300 bg-white px-2.5 py-1 font-semibold text-sky-700 hover:bg-sky-50 cursor-pointer"
                  >
                    {showScriptCode ? "ซ่อนโค้ด" : "ดูโค้ด"}
                  </button>
                </div>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-slate-600">
                <li>
                  เปิด{" "}
                  <a
                    href="https://script.google.com/"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-sky-700 underline"
                  >
                    script.google.com
                  </a>{" "}
                  แล้วกด New project วางโค้ด <code className="font-mono">Code.gs</code>
                </li>
                <li>
                  กด <strong>Deploy → New deployment → Type: Web app</strong>
                </li>
                <li>
                  ตั้งค่า <strong>Execute as: Me</strong> และ{" "}
                  <strong>Who has access: Anyone</strong> แล้วกด Deploy
                </li>
                <li>นำ Web app URL (ลงท้ายด้วย <code className="font-mono">/exec</code>) มาวางด้านล่าง</li>
              </ol>

              {showScriptCode && (
                <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 text-[11px] text-slate-100 font-mono">
                  {APPS_SCRIPT_CODE}
                </pre>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="font-semibold text-slate-800">
                    Google Apps Script Web App URL *
                  </label>
                  {effectiveDraft.appsScriptUrl.trim().startsWith("https://script.google.com/") && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      <i className="fa-solid fa-circle-check"></i>
                      {effectiveDraft.appsScriptUrl.trim() === settings.appsScriptUrl.trim()
                        ? "บันทึกไว้ในระบบแล้ว"
                        : "พร้อมบันทึก"}
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={effectiveDraft.appsScriptUrl}
                    onChange={(e) =>
                      updateDraft({ appsScriptUrl: e.target.value })
                    }
                    onBlur={(e) => {
                      const trimmed = e.target.value.trim();
                      if (trimmed !== effectiveDraft.appsScriptUrl) {
                        updateDraft({ appsScriptUrl: trimmed });
                      }
                    }}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                  />
                  {effectiveDraft.appsScriptUrl.trim() && (
                    <button
                      type="button"
                      onClick={() => updateDraft({ appsScriptUrl: "" })}
                      title="ล้างลิงก์"
                      className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-rose-600 cursor-pointer"
                    >
                      ล้าง
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={testing}
                    onClick={() => void handleTestConnection()}
                    className="rounded-xl border border-sky-300 bg-white px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-50 cursor-pointer disabled:opacity-50"
                  >
                    {testing ? "กำลังตรวจ..." : "ทดสอบและบันทึก"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {effectiveDraft.provider !== "apps_script" && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
              <p className="text-slate-600">
                {effectiveDraft.provider === "brevo"
                  ? "Brevo Free Plan ส่งได้ 300 ฉบับ/วัน โดยไม่ต้องผูกบัตรเครดิต (ต้องใช้หลัง deploy บน Cloudflare Worker)"
                  : "Resend Free Plan ส่งได้ 3,000 ฉบับ/เดือน (ทดสอบส่งเข้าอีเมลตัวเองได้ทันทีด้วย onboarding@resend.dev หรือยืนยันโดเมนเพื่อส่งให้พนักงาน)"}
              </p>
              <div>
                <label className="block font-semibold text-slate-800 mb-1">
                  {effectiveDraft.provider === "brevo" ? "Brevo API Key *" : "Resend API Key *"}
                </label>
                <input
                  type="password"
                  value={effectiveDraft.apiKey}
                  onChange={(e) => updateDraft({ apiKey: e.target.value })}
                  placeholder={effectiveDraft.provider === "brevo" ? "xkeysib-..." : "re_..."}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                ชื่อผู้ส่งเริ่มต้น (Sender Name)
              </label>
              <input
                type="text"
                value={effectiveDraft.senderName}
                onChange={(e) => updateDraft({ senderName: e.target.value })}
                placeholder="IT Security Awareness"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                อีเมลผู้ส่ง / Reply-To
              </label>
              <input
                type="email"
                value={effectiveDraft.senderEmail}
                onChange={(e) => updateDraft({ senderEmail: e.target.value })}
                placeholder="security@cmfrozen.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1">
              URL เว็บไซต์สำหรับลิงก์ฝึกอบรมเมื่อพนักงานคลิกอีเมล
            </label>
            <input
              type="url"
              value={effectiveDraft.baseUrl}
              onChange={(e) => updateDraft({ baseUrl: e.target.value })}
              placeholder="https://phishguard-sim-th.testsendmail.workers.dev"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>

          <div className="sticky bottom-0 -mx-6 -mb-6 flex justify-end gap-2 border-t border-slate-100 bg-white px-6 py-4 rounded-b-2xl">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer disabled:opacity-50"
            >
              {saving ? "กำลังบันทึก..." : "บันทึกการตั้งค่า"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SendRealEmailModalProps {
  open: boolean;
  campaign: Campaign | null;
  template: PhishingTemplate | undefined;
  recipients: ImportedRecipient[];
  settings: EmailDeliverySettings;
  serverDefaults?: ServerEmailDefaults;
  onClose: () => void;
  onOpenSettings: () => void;
  onSentRecorded: (
    campaignId: string,
    sentTargets: EmailRecipientTarget[],
    openWindowHours?: number
  ) => Promise<void> | void;
}

const PRESET_OPEN_HOURS = ["1", "6", "12", "24", "48", "72"];

export function SendRealEmailModal({
  open,
  campaign,
  template,
  recipients,
  settings,
  serverDefaults,
  onClose,
  onOpenSettings,
  onSentRecorded,
}: SendRealEmailModalProps) {
  const initialHours = campaign?.openWindowHours;
  const initialPreset =
    initialHours === undefined
      ? "24"
      : initialHours <= 0
        ? "none"
        : PRESET_OPEN_HOURS.includes(String(initialHours))
          ? String(initialHours)
          : "custom";

  const [sendMode, setSendMode] = useState<"test" | "batch">("test");
  const [testEmail, setTestEmail] = useState("");
  const [testName, setTestName] = useState("ผู้ทดสอบระบบ");
  const [safeTestMode, setSafeTestMode] = useState(false);
  const [openWindowPreset, setOpenWindowPreset] = useState<string>(initialPreset);
  const [customOpenHours, setCustomOpenHours] = useState<string>(
    String(initialHours && initialHours > 0 ? initialHours : 24)
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(
    null
  );

  const matchingRecipients = useMemo(() => {
    if (!campaign) return [];
    const base = recipients.filter(
      (r) =>
        matchesTargetDepartments(r.department, campaign.targetDepartments) ||
        r.assignedCampaignId === campaign.id
    );
    const q = searchTerm.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.employeeCode.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.role.toLowerCase().includes(q)
    );
  }, [campaign, recipients, searchTerm]);

  if (!open || !campaign || !template) return null;

  const configured = isEmailSettingsConfigured(settings, serverDefaults);

  const toggleRecipient = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectFirstBatch = (limit?: number) => {
    const slice =
      limit !== undefined
        ? matchingRecipients.slice(0, limit)
        : matchingRecipients;
    setSelectedIds(slice.map((r) => r.id));
  };

  const activeTargets: EmailRecipientTarget[] =
    sendMode === "test"
      ? testEmail.trim()
        ? [
            {
              id: `emp-test-${campaign.id}-${testEmail
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")}`,
              employeeCode: "TEST-001",
              name: testName.trim() || testEmail.trim().split("@")[0],
              email: testEmail.trim(),
              department: campaign.targetDepartments[0] ?? "IT",
              role: "Test Recipient",
            },
          ]
        : []
      : matchingRecipients
          .filter((r) => selectedIds.includes(r.id))
          .map((r) => ({
            id: `emp-real-${campaign.id}-${r.id}`,
            employeeCode: r.employeeCode,
            name: r.name,
            email: r.email,
            department: r.department,
            role: r.role,
          }));

  const handleSend = async () => {
    if (activeTargets.length === 0) {
      await showWarningAlert(
        "ยังไม่มีผู้รับอีเมล",
        sendMode === "test"
          ? "กรุณาระบุอีเมลปลายทางสำหรับส่งทดสอบ"
          : "กรุณาเลือกผู้รับอย่างน้อย 1 รายชื่อ"
      );
      return;
    }

    if (!configured) {
      await showWarningAlert(
        "ยังไม่ได้ตั้งค่าช่องทางส่งอีเมลฟรี",
        "กรุณากดปุ่ม 'ตั้งค่าช่องทางส่งอีเมล' เพื่อใส่ Google Apps Script URL (ฟรี 100%) หรือเลือกดาวน์โหลด .eml ด้านล่าง"
      );
      return;
    }

    const parsedOpenHours =
      openWindowPreset === "none"
        ? 0
        : openWindowPreset === "custom"
          ? Number(customOpenHours)
          : Number(openWindowPreset);
    const effectiveOpenHours =
      Number.isFinite(parsedOpenHours) && parsedOpenHours > 0
        ? parsedOpenHours
        : 0;

    setSending(true);
    setProgress({ sent: 0, total: activeTargets.length });

    const succeeded: EmailRecipientTarget[] = [];
    const failed: { email: string; error: string }[] = [];
    const beaconPromises: Promise<void>[] = [];
    let lastQuota: number | undefined;
    let lastAccountEmail: string | undefined;
    const isPlainConnectivityTest = sendMode === "test" && safeTestMode;

    for (let i = 0; i < activeTargets.length; i += 1) {
      const target = activeTargets[i];
      const baseOrigin = settings.baseUrl || window.location.origin;
      const mail = isPlainConnectivityTest
        ? buildSafeTestEmailContent(template, target, campaign, baseOrigin)
        : buildPhishingEmailContent(template, target, campaign, baseOrigin);

      const res = await sendRealEmail(settings, {
        to: target.email,
        toName: target.name,
        subject: mail.subject,
        htmlBody: mail.htmlBody,
        textBody: mail.textBody,
        replyTo: settings.senderEmail || undefined,
      });

      if (res.ok) {
        const nowMs = Date.now();
        const sentAt = new Date(nowMs).toISOString();
        const openDeadlineAt =
          effectiveOpenHours > 0
            ? new Date(nowMs + effectiveOpenHours * 3600_000).toISOString()
            : undefined;
        succeeded.push({
          ...target,
          sentAt,
          openDeadlineAt,
        });
        if (res.remainingQuota !== undefined) lastQuota = res.remainingQuota;
        if (res.accountEmail) lastAccountEmail = res.accountEmail;
        beaconPromises.push(
          sendTrackingBeacon(
            {
              campaignId: campaign.id,
              recordId: target.id,
              email: target.email,
              name: target.name,
              employeeCode: target.employeeCode,
              department: target.department,
              status: "not_opened",
              sentAt,
              openDeadlineAt,
            },
            settings.appsScriptUrl
          )
        );
      } else {
        failed.push({
          email: target.email,
          error: res.error || "ส่งไม่สำเร็จ",
        });
      }
      setProgress({ sent: i + 1, total: activeTargets.length });
    }

    if (beaconPromises.length > 0) {
      await Promise.all(beaconPromises);
    }

    if (succeeded.length > 0) {
      await onSentRecorded(
        campaign.id,
        succeeded,
        effectiveOpenHours > 0 ? effectiveOpenHours : undefined
      );
    }

    setSending(false);
    setProgress(null);

    if (failed.length === 0) {
      const quotaNote =
        lastQuota !== undefined
          ? `<br/><span style="font-size:12px;color:#475569;">โควตาคงเหลือวันนี้: <strong>${lastQuota}</strong> ฉบับ${
              lastAccountEmail ? ` (บัญชี: ${lastAccountEmail})` : ""
            }</span>`
          : "";
      const deliveryHint =
        settings.provider === "apps_script"
          ? `<br/><span style="font-size:12px;color:#64748b;">หมายเหตุ: การส่งผ่าน Google Apps Script (MailApp) จะไม่แสดงในโฟลเดอร์ Sent ของ Gmail และหากส่งเนื้อหาจำลอง Phishing ไปยังเมลองค์กร อาจถูกกรองไปที่ Junk / Spam / Quarantine</span>`
          : "";
      await showSuccessAlert(
        isPlainConnectivityTest
          ? `ส่งเมลทดสอบระบบสำเร็จ ${succeeded.length} ฉบับ`
          : `ส่งอีเมลจริงสำเร็จ ${succeeded.length} ฉบับ`,
        `${
          isPlainConnectivityTest
            ? "ระบบส่งอีเมลทดสอบแบบปกติแล้ว กรุณาตรวจสอบ Inbox หรือ Junk/Spam ของอีเมลปลายทาง"
            : `ระบบส่งอีเมลทดสอบแคมเปญ "<strong>${campaign.name}</strong>" แล้ว และบันทึกผู้รับเข้าสู่ตารางติดตามผลเรียบร้อย`
        }${quotaNote}${deliveryHint}`
      );
      onClose();
    } else {
      await showWarningAlert(
        `ส่งสำเร็จ ${succeeded.length} ฉบับ / ไม่สำเร็จ ${failed.length} ฉบับ`,
        `ตัวอย่างสาเหตุ: ${failed[0].email} — ${failed[0].error}`
      );
    }
  };

  const handleExportEml = () => {
    const sampleTarget: EmailRecipientTarget = activeTargets[0] ?? {
      id: `emp-eml-${campaign.id}`,
      employeeCode: "SAMPLE",
      name: "พนักงานทดสอบ",
      email: testEmail.trim() || "recipient@cmfrozen.com",
      department: campaign.targetDepartments[0] ?? "IT",
      role: "Staff",
    };
    const mail = buildPhishingEmailContent(
      template,
      sampleTarget,
      campaign,
      settings.baseUrl || window.location.origin
    );
    downloadEmlFile({
      fromName: settings.senderName || template.senderName,
      fromEmail: settings.senderEmail || template.senderEmail,
      toEmail: sampleTarget.email,
      subject: mail.subject,
      htmlBody: mail.htmlBody,
      filename: `${campaign.id}-${sampleTarget.employeeCode}.eml`,
    });
    showToast("ดาวน์โหลดไฟล์ .eml แล้ว (เปิดด้วย Outlook / Mail ได้ทันที)", "success");
  };

  const handleOpenMailto = () => {
    const sampleTarget: EmailRecipientTarget = activeTargets[0] ?? {
      id: `emp-mailto-${campaign.id}`,
      employeeCode: "SAMPLE",
      name: "พนักงานทดสอบ",
      email: testEmail.trim() || "",
      department: campaign.targetDepartments[0] ?? "IT",
      role: "Staff",
    };
    const mail = buildPhishingEmailContent(
      template,
      sampleTarget,
      campaign,
      settings.baseUrl || window.location.origin
    );
    window.location.href = buildMailtoHref({
      to: sampleTarget.email,
      subject: mail.subject,
      body: mail.textBody,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-paper-plane text-sky-600"></i>
              <span>ส่งอีเมลทดสอบจริง: {campaign.name}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              เทมเพลต: {template.title} · ปุ่มในอีเมลจะลิงก์กลับมาบันทึกผลที่หน้า Training อัตโนมัติ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Connection status */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
              configured
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <div className="flex items-center gap-2">
              <i
                className={`fa-solid ${
                  configured ? "fa-circle-check text-emerald-600" : "fa-triangle-exclamation text-amber-600"
                }`}
              ></i>
              <span>
                {configured
                  ? `พร้อมส่งอีเมลจริงผ่าน ${
                      settings.provider === "apps_script"
                        ? "Google Apps Script (ฟรี)"
                        : settings.provider === "brevo"
                          ? "Brevo Free API"
                          : "Resend Free API"
                    }`
                  : "ยังไม่ได้ตั้งค่าผู้ให้บริการส่งอีเมล (สามารถตั้งค่าฟรีหรือดาวน์โหลด .eml ส่งเองได้)"}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg border border-current/25 bg-white px-3 py-1 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              <i className="fa-solid fa-gear mr-1"></i>
              ตั้งค่าช่องทางส่งเมล
            </button>
          </div>

          {/* Open Window Timer Setting */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                <i className="fa-regular fa-clock text-amber-600"></i>
                <span>กำหนดเวลาการเปิดอ่านอีเมล (Unopened Timeout)</span>
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={openWindowPreset}
                  onChange={(e) => setOpenWindowPreset(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  <option value="24">ภายใน 24 ชั่วโมง (แนะนำ)</option>
                  <option value="1">ภายใน 1 ชั่วโมง</option>
                  <option value="6">ภายใน 6 ชั่วโมง</option>
                  <option value="12">ภายใน 12 ชั่วโมง</option>
                  <option value="48">ภายใน 48 ชั่วโมง (2 วัน)</option>
                  <option value="72">ภายใน 72 ชั่วโมง (3 วัน)</option>
                  <option value="custom">กำหนดเอง (ชั่วโมง)</option>
                  <option value="none">ไม่จำกัดเวลา</option>
                </select>
                {openWindowPreset === "custom" && (
                  <input
                    type="number"
                    min="0.05"
                    step="any"
                    value={customOpenHours}
                    onChange={(e) => setCustomOpenHours(e.target.value)}
                    placeholder="ชม."
                    className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              {openWindowPreset === "none"
                ? "ไม่กำหนดเส้นตายการเปิดอ่าน (จะคงสถานะ 'ยังไม่เปิดอ่าน' จนกว่าผู้รับจะเปิด)"
                : `หากผู้รับไม่เปิดอ่านภายใน ${
                    openWindowPreset === "custom"
                      ? customOpenHours || "24"
                      : openWindowPreset
                  } ชั่วโมงหลังส่ง ระบบจะย้ายและเก็บ Log แยกเป็นสถานะ "ไม่อ่านเมล (เกินกำหนด)" อัตโนมัติ (ใส่ทศนิยมได้ เช่น 0.05 = 3 นาที สำหรับทดสอบ)`}
            </p>
          </div>

          {/* Mode switch */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSendMode("test")}
              className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                sendMode === "test"
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <i className="fa-solid fa-vial mr-1.5"></i>
              ส่งทดสอบ 1 ฉบับ (ระบุอีเมลเอง)
            </button>
            <button
              type="button"
              onClick={() => setSendMode("batch")}
              className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                sendMode === "batch"
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              <i className="fa-solid fa-users mr-1.5"></i>
              เลือกจากรายชื่อเป้าหมาย ({matchingRecipients.length} คน)
            </button>
          </div>

          {sendMode === "test" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    อีเมลปลายทางสำหรับทดสอบ *
                  </label>
                  <input
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="your-email@cmfrozen.com"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ชื่อผู้รับ (แสดงในคำทักทาย)
                  </label>
                  <input
                    type="text"
                    value={testName}
                    onChange={(e) => setTestName(e.target.value)}
                    placeholder="ธีรพงษ์"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={safeTestMode}
                  onChange={(e) => setSafeTestMode(e.target.checked)}
                  className="mt-0.5 accent-sky-600"
                />
                <span>
                  <strong>ส่งเป็นข้อความทดสอบระบบปกติ (Safe Delivery Test)</strong>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    ใช้ทดสอบว่าปลายทางรับเมลได้จริงโดยไม่ติดตัวกรองคำว่า &quot;รหัสผ่านหมดอายุ&quot; หรือโดเมนจำลอง Phishing
                  </span>
                </span>
              </label>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="ค้นหาชื่อ หรืออีเมลพนักงาน..."
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => selectFirstBatch(5)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    เลือก 5 คนแรก
                  </button>
                  <button
                    type="button"
                    onClick={() => selectFirstBatch()}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    เลือกทั้งหมด ({matchingRecipients.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    ล้างที่เลือก
                  </button>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {matchingRecipients.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    ไม่พบรายชื่อในแผนกเป้าหมายของแคมเปญนี้
                  </p>
                ) : (
                  matchingRecipients.map((r) => {
                    const checked = selectedIds.includes(r.id);
                    return (
                      <label
                        key={r.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRecipient(r.id)}
                            className="accent-sky-600"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {r.name}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono truncate">
                              {r.email}
                            </p>
                          </div>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 shrink-0">
                          {getDepartmentLabel(r.department)}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                เลือกแล้ว <strong>{selectedIds.length}</strong> รายชื่อ (Gmail ฟรีส่งได้สูงสุด 100 ฉบับ/วัน)
              </p>
            </div>
          )}

          {progress && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
              <i className="fa-solid fa-spinner fa-spin mr-2"></i>
              กำลังส่งอีเมล {progress.sent} / {progress.total} ฉบับ...
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportEml}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                title="ดาวน์โหลดไฟล์ .eml เพื่อเปิดส่งผ่าน Outlook/Thunderbird"
              >
                <i className="fa-solid fa-file-arrow-down text-slate-600"></i>
                <span>ดาวน์โหลด .eml</span>
              </button>
              <button
                type="button"
                onClick={handleOpenMailto}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <i className="fa-solid fa-up-right-from-square text-slate-600"></i>
                <span>เปิดในแอปเมล (mailto)</span>
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={sending}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ปิด
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleSend()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer disabled:opacity-50"
              >
                <i className="fa-solid fa-paper-plane"></i>
                <span>
                  {sending
                    ? "กำลังส่ง..."
                    : `ส่งอีเมลจริง (${activeTargets.length} ฉบับ)`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
