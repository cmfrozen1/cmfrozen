"use client";

import React, { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useSimulation } from "@/context/SimulationContext";
import {
  showConfirmAlert,
  showSuccessAlert,
  showToast,
  showWarningAlert,
} from "@/lib/alerts";
import {
  DEFAULT_CUSTOM_HTML_STARTER,
  renderCustomTemplateHtml,
} from "@/lib/emailSender";
import {
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  PhishingTemplate,
  TemplateCategory,
  TemplateDifficulty,
} from "@/types/simulation";

const HTML_VARIABLE_TOKENS: { token: string; label: string }[] = [
  { token: "{{recipientName}}", label: "ชื่อผู้รับ" },
  { token: "{{subject}}", label: "หัวข้ออีเมล" },
  { token: "{{senderName}}", label: "ชื่อผู้ส่ง" },
  { token: "{{senderEmail}}", label: "อีเมลผู้ส่ง" },
  { token: "{{body}}", label: "เนื้อหาจากช่องกรอก" },
  { token: "{{ctaLabel}}", label: "ข้อความปุ่ม CTA" },
  { token: "{{ctaUrl}}", label: "ลิงก์คลิกอบรม" },
  { token: "{{reportUrl}}", label: "ลิงก์รายงาน" },
  { token: "{{campaignName}}", label: "ชื่อแคมเปญ" },
];

function buildStandardPreviewHtml(params: {
  senderName: string;
  senderEmail: string;
  subject: string;
  paragraphs: string[];
  ctaLabel: string;
}): string {
  const esc = (t: string) =>
    t
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const bodyHtml =
    params.paragraphs.length > 0
      ? params.paragraphs
          .map(
            (p) =>
              `<p style="margin:0 0 12px 0;font-size:14px;line-height:1.65;color:#1e293b;">${esc(p)}</p>`
          )
          .join("")
      : `<p style="margin:0 0 12px 0;font-size:14px;color:#94a3b8;">(พิมพ์ข้อความในช่องเนื้อหาอีเมลเพื่อดูตัวอย่างที่นี่)</p>`;
  return `<!DOCTYPE html>
<html lang="th"><head><meta charset="utf-8" /></head>
<body style="margin:0;padding:18px;background:#f1f5f9;font-family:'Sarabun',Tahoma,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:#0f172a;padding:16px 20px;color:#ffffff;">
        <div style="font-size:15px;font-weight:700;">${esc(params.senderName || "ชื่อผู้ส่ง")}</div>
        <div style="font-size:12px;color:#94a3b8;margin-top:2px;">${esc(params.senderEmail || "sender@example.internal-test")}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:20px;">
        <p style="margin:0 0 12px 0;font-size:14px;color:#475569;">เรียน คุณสมชาย ใจดี (ตัวอย่าง)</p>
        ${bodyHtml}
        <div style="margin:22px 0;text-align:center;">
          <span style="display:inline-block;background:#0284c7;color:#fff;font-weight:700;font-size:13px;padding:10px 22px;border-radius:8px;">
            ${esc(params.ctaLabel || "ดำเนินการตรวจสอบ")}
          </span>
        </div>
      </td>
    </tr>
  </table>
</body></html>`;
}

export default function TemplatesPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const { templates, campaigns, addTemplate, updateTemplate, deleteTemplate } =
    useSimulation();
  const canManageTemplates = hasPermission("manage_templates");

  const [categoryFilter, setCategoryFilter] = useState<
    TemplateCategory | "all"
  >("all");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    templates[0]?.id ?? ""
  );
  const [showRedFlags, setShowRedFlags] = useState<boolean>(true);
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );

  // Custom template form state
  const [contentMode, setContentMode] = useState<"standard" | "html">("html");
  const [title, setTitle] = useState("");
  const [category, setCategory] =
    useState<TemplateCategory>("IT_IMPERSONATION");
  const [difficulty, setDifficulty] = useState<TemplateDifficulty>("Medium");
  const [senderName, setSenderName] = useState("");
  const [senderEmail, setSenderEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [htmlCode, setHtmlCode] = useState(DEFAULT_CUSTOM_HTML_STARTER);
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "mobile">(
    "desktop"
  );
  const [ctaLabel, setCtaLabel] = useState("ตรวจสอบข้อมูลเพิ่มเติม");
  const [redFlagHint, setRedFlagHint] = useState("");
  const htmlTextareaRef = useRef<HTMLTextAreaElement>(null);
  const formContainerRef = useRef<HTMLFormElement>(null);

  const filteredTemplates = useMemo(() => {
    if (categoryFilter === "all") return templates;
    return templates.filter((t) => t.category === categoryFilter);
  }, [templates, categoryFilter]);

  const activeTemplate: PhishingTemplate | undefined =
    templates.find((t) => t.id === selectedTemplateId) ?? filteredTemplates[0];

  const livePreviewParagraphs = useMemo(
    () =>
      bodyText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    [bodyText]
  );

  const liveFormPreviewHtml = useMemo(() => {
    if (contentMode === "html") {
      const sourceHtml =
        htmlCode.trim() ||
        `<div style="padding:24px;text-align:center;color:#64748b;font-family:Tahoma,sans-serif;">วางโค้ด HTML ในช่อง Text Editor ด้านซ้ายเพื่อดูตัวอย่างแบบเรียลไทม์</div>`;
      return renderCustomTemplateHtml(sourceHtml, {
        subject: subject.trim() || "หัวข้ออีเมลตัวอย่าง",
        senderName: senderName.trim() || "ฝ่าย IT Security",
        senderEmail: senderEmail.trim() || "alert@company-verify.internal-test",
        ctaLabel: ctaLabel.trim() || "ตรวจสอบข้อมูลเพิ่มเติม",
        ctaUrl: "#preview-cta",
        reportUrl: "#preview-report",
        recipientName: "สมชาย ใจดี (ตัวอย่าง)",
        recipientEmail: "somchai@cmfrozen.com",
        campaignName: title.trim() || "แคมเปญทดสอบองค์กร",
        bodyParagraphs:
          livePreviewParagraphs.length > 0
            ? livePreviewParagraphs
            : ["นี่คือตัวอย่างข้อความจากช่องกรอก 'เนื้อหาอีเมล' ที่แทรกผ่าน {{body}}"],
      });
    }
    return buildStandardPreviewHtml({
      senderName: senderName.trim(),
      senderEmail: senderEmail.trim(),
      subject: subject.trim(),
      paragraphs: livePreviewParagraphs,
      ctaLabel: ctaLabel.trim(),
    });
  }, [
    contentMode,
    htmlCode,
    subject,
    senderName,
    senderEmail,
    ctaLabel,
    title,
    livePreviewParagraphs,
  ]);

  const activeInboxPreviewHtml = useMemo(() => {
    if (!activeTemplate?.htmlContent?.trim()) return "";
    return renderCustomTemplateHtml(activeTemplate.htmlContent, {
      subject: activeTemplate.subject,
      senderName: activeTemplate.senderName,
      senderEmail: activeTemplate.senderEmail,
      ctaLabel: activeTemplate.ctaLabel,
      ctaUrl: "#sim-cta",
      reportUrl: "#sim-report",
      recipientName: "สมชาย ใจดี (ตัวอย่างพนักงาน)",
      recipientEmail: "employee@cmfrozen.com",
      campaignName: "Simulation Sandbox",
      bodyParagraphs: activeTemplate.bodyParagraphs,
    });
  }, [activeTemplate]);

  const resetForm = () => {
    setEditingTemplateId(null);
    setContentMode("html");
    setTitle("");
    setCategory("IT_IMPERSONATION");
    setDifficulty("Medium");
    setSenderName("");
    setSenderEmail("");
    setSubject("");
    setBodyText("");
    setHtmlCode(DEFAULT_CUSTOM_HTML_STARTER);
    setCtaLabel("ตรวจสอบข้อมูลเพิ่มเติม");
    setRedFlagHint("");
  };

  const openEditTemplate = (tpl: PhishingTemplate) => {
    setEditingTemplateId(tpl.isCustom ? tpl.id : null);
    setContentMode(tpl.htmlContent ? "html" : "standard");
    setTitle(tpl.isCustom ? tpl.title : `${tpl.title} (สำเนา)`);
    setCategory(tpl.category);
    setDifficulty(tpl.difficulty);
    setSenderName(tpl.senderName);
    setSenderEmail(tpl.senderEmail);
    setSubject(tpl.subject);
    setBodyText(tpl.bodyParagraphs.join("\n"));
    setHtmlCode(tpl.htmlContent?.trim() || DEFAULT_CUSTOM_HTML_STARTER);
    setCtaLabel(tpl.ctaLabel);
    setRedFlagHint(tpl.redFlags[0]?.detail || "");
    setShowCreateForm(true);
    window.setTimeout(() => {
      formContainerRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 50);
  };

  const insertTokenAtCursor = (token: string) => {
    const el = htmlTextareaRef.current;
    if (!el) {
      setHtmlCode((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? htmlCode.length;
    const end = el.selectionEnd ?? htmlCode.length;
    const next = htmlCode.slice(0, start) + token + htmlCode.slice(end);
    setHtmlCode(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleReportPhishing = async () => {
    if (!activeTemplate) return;
    await showSuccessAlert(
      "รายงานอีเมลต้องสงสัยสำเร็จ!",
      `ยอดเยี่ยม! คุณสังเกตเห็นจุดผิดปกติในเทมเพลต "<strong>${activeTemplate.title}</strong>" และกดรายงานได้ถูกต้อง พฤติกรรมนี้ช่วยป้องกันองค์กรจากภัยคุกคามได้จริง`
    );
  };

  const handleSimulateClick = () => {
    if (!activeTemplate) return;
    router.push(
      `/training/?template=${encodeURIComponent(activeTemplate.id)}&mode=clicked`
    );
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasBody =
      contentMode === "html" ? Boolean(htmlCode.trim()) : Boolean(bodyText.trim());

    if (
      !title.trim() ||
      !senderName.trim() ||
      !senderEmail.trim() ||
      !subject.trim() ||
      !hasBody
    ) {
      await showWarningAlert(
        "ข้อมูลเทมเพลตไม่ครบถ้วน",
        contentMode === "html"
          ? "กรุณากรอกชื่อเทมเพลต ผู้ส่ง อีเมลผู้ส่ง หัวข้อ และโค้ด HTML ให้ครบก่อนบันทึก"
          : "กรุณากรอกชื่อเทมเพลต ผู้ส่ง อีเมลผู้ส่ง หัวข้อ และเนื้อหาอีเมลให้ครบก่อนบันทึก"
      );
      return;
    }

    const paragraphs = bodyText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const payload = {
      title: title.trim(),
      category,
      difficulty,
      senderName: senderName.trim(),
      senderEmail: senderEmail.trim(),
      subject: subject.trim(),
      bodyParagraphs:
        paragraphs.length > 0
          ? paragraphs
          : [
              htmlCode
                .replace(/<style[\s\S]*?<\/style>/gi, " ")
                .replace(/<[^>]+>/g, " ")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 280) || subject.trim(),
            ],
      htmlContent: contentMode === "html" ? htmlCode.trim() : undefined,
      ctaLabel: ctaLabel.trim() || "ดำเนินการตรวจสอบ",
      simulatedUrl: "https://sim-portal.company-verify.internal-test/check",
      requiresFormCheck: false,
      isoControlRef: "ISO 27001 A.6.3 / NIST PR.AT-01",
      redFlags: [
        {
          id: `rf-custom-${Date.now()}`,
          label: "จุดสังเกตที่กำหนดโดยผู้ดูแลระบบ",
          detail:
            redFlagHint.trim() ||
            "ตรวจสอบโดเมนผู้ส่งและเนื้อหาที่สร้างความเร่งด่วนผิดปกติ",
          indicatorType: "sender" as const,
        },
      ],
    };

    if (editingTemplateId) {
      updateTemplate(editingTemplateId, payload);
      setSelectedTemplateId(editingTemplateId);
      setShowCreateForm(false);
      resetForm();
      await showSuccessAlert(
        "อัปเดตเทมเพลตสำเร็จ",
        `บันทึกการแก้ไขเทมเพลต "${payload.title}" เรียบร้อยแล้ว`
      );
      return;
    }

    const created = addTemplate(payload);

    setSelectedTemplateId(created.id);
    setShowCreateForm(false);
    resetForm();

    await showSuccessAlert(
      "บันทึกเทมเพลตจำลองสำเร็จ",
      `เพิ่มเทมเพลต "${created.title}" เข้าสู่คลังทดสอบองค์กรเรียบร้อยแล้ว`
    );
  };

  const handleDeleteTemplate = async (tpl: PhishingTemplate) => {
    const linkedCampaignCount = campaigns.filter(
      (c) => c.templateId === tpl.id
    ).length;
    const warningNote =
      linkedCampaignCount > 0
        ? `<br/><span class="text-xs text-rose-600">หมายเหตุ: มีแคมเปญ ${linkedCampaignCount} รายการที่ใช้งานเทมเพลตนี้อยู่</span>`
        : "";

    const res = await showConfirmAlert(
      "ยืนยันการลบเทมเพลต?",
      `ต้องการลบเทมเพลต "<strong>${tpl.title}</strong>" ออกจากคลังใช่หรือไม่${warningNote}`,
      "ลบเทมเพลต",
      "ยกเลิก"
    );
    if (res.isConfirmed) {
      deleteTemplate(tpl.id);
      if (selectedTemplateId === tpl.id) {
        const remaining = templates.filter((t) => t.id !== tpl.id);
        setSelectedTemplateId(remaining[0]?.id ?? "");
      }
      showToast(`ลบเทมเพลต "${tpl.title}" เรียบร้อยแล้ว`, "success");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            คลังเทมเพลตและจำลองกล่องข้อความพนักงาน
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            รวมเทมเพลตอีเมลหลอกลวงภาษาไทยที่เข้ากับบริบทองค์กร พร้อมระบบวิเคราะห์จุดสังเกตและทดสอบมุมมองพนักงาน
          </p>
        </div>

        {canManageTemplates && (
          <button
            type="button"
            onClick={() => {
              if (showCreateForm) {
                setShowCreateForm(false);
                resetForm();
              } else {
                resetForm();
                setShowCreateForm(true);
              }
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <i
              className={`fa-solid ${showCreateForm ? "fa-xmark" : "fa-plus"}`}
            ></i>
            <span>
              {showCreateForm
                ? "ปิดฟอร์มสร้างเทมเพลต"
                : "สร้างเทมเพลตใหม่ (รองรับ HTML)"}
            </span>
          </button>
        )}
      </div>

      {/* Create Template Form */}
      {canManageTemplates && showCreateForm && (
        <form
          ref={formContainerRef}
          onSubmit={handleCreateTemplate}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-pen-to-square text-sky-600"></i>
              <span>
                {editingTemplateId
                  ? "แก้ไขเทมเพลตทดสอบ Phishing"
                  : "เพิ่มเทมเพลตทดสอบ Phishing ใหม่"}
              </span>
            </h2>

            {/* Mode Switch */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setContentMode("html")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  contentMode === "html"
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <i className="fa-solid fa-code"></i>
                <span>วางโค้ด HTML / AI Design</span>
              </button>
              <button
                type="button"
                onClick={() => setContentMode("standard")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  contentMode === "standard"
                    ? "bg-sky-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <i className="fa-solid fa-align-left"></i>
                <span>ข้อความมาตรฐาน</span>
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ชื่อเทมเพลต *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น แจ้งเตือนอัปเดต VPN องค์กร"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                หมวดหมู่สถานการณ์
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as TemplateCategory)
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {(Object.keys(CATEGORY_LABELS) as TemplateCategory[]).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ระดับความซับซ้อน
              </label>
              <select
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as TemplateDifficulty)
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {(Object.keys(DIFFICULTY_LABELS) as TemplateDifficulty[]).map(
                  (diff) => (
                    <option key={diff} value={diff}>
                      {DIFFICULTY_LABELS[diff]}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ชื่อผู้ส่งที่แสดง *
              </label>
              <input
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="เช่น ฝ่าย IT Network"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                อีเมลจำลองผู้ส่ง (.internal-test) *
              </label>
              <input
                type="text"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                placeholder="alert@vpn-verify.internal-test"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ข้อความปุ่ม (CTA)
              </label>
              <input
                type="text"
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              หัวข้ออีเมล (Subject) *
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="เช่น [ด่วน] กรุณาอัปเดตใบรับรอง VPN ก่อน 18:00 น."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                เนื้อหาอีเมล {contentMode === "html" ? "(ค่าสำหรับตัวแปร {{body}} - ไม่บังคับ)" : "(ขึ้นบรรทัดใหม่เพื่อแบ่งย่อหน้า) *"}
              </label>
              <textarea
                rows={4}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                placeholder="เรียน พนักงานทุกท่าน... (ข้อความนี้จะถูกนำไปแสดงใน {{body}} ของโค้ด HTML ด้วย)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                คำอธิบายจุดสังเกตสำหรับสอนพนักงาน (Red Flag)
              </label>
              <textarea
                rows={4}
                value={redFlagHint}
                onChange={(e) => setRedFlagHint(e.target.value)}
                placeholder="อธิบายว่าทำไมอีเมลนี้จึงน่าสงสัย เช่น โดเมนผู้ส่งไม่ใช่ของบริษัท..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Text Editor + Live Preview */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            {contentMode === "html" ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <i className="fa-solid fa-file-code text-indigo-600"></i>
                    <span>HTML Text Editor (วางโค้ดที่ออกแบบเองหรือจาก AI) *</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHtmlCode(DEFAULT_CUSTOM_HTML_STARTER)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      โหลดโค้ดตัวอย่าง
                    </button>
                    <button
                      type="button"
                      onClick={() => setHtmlCode("")}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      ล้างโค้ด
                    </button>
                  </div>
                </div>

                {/* Insertable variable chips */}
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-2.5 space-y-1.5">
                  <p className="text-[11px] font-semibold text-indigo-900">
                    <i className="fa-solid fa-wand-magic-sparkles mr-1"></i>
                    คลิกเพื่อแทรกค่าจากช่องกรอกด้านบนลงในโค้ด HTML (หรือวาง HTML จาก AI โดยตรงระบบจะผูกลิงก์ติดตามผลให้อัตโนมัติ):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {HTML_VARIABLE_TOKENS.map((item) => (
                      <button
                        key={item.token}
                        type="button"
                        onClick={() => insertTokenAtCursor(item.token)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-mono text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                        title={`แทรก ${item.token} (${item.label})`}
                      >
                        <span>{item.token}</span>
                        <span className="font-sans text-[10px] text-slate-500">
                          {item.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  ref={htmlTextareaRef}
                  rows={18}
                  value={htmlCode}
                  onChange={(e) => setHtmlCode(e.target.value)}
                  spellCheck={false}
                  placeholder="<!DOCTYPE html><html>... วางโค้ด HTML ของคุณหรือจาก AI ที่นี่ ..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-emerald-300 focus:border-sky-500 focus:outline-none"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 flex flex-col justify-center items-center text-center space-y-2">
                <i className="fa-solid fa-code text-2xl text-slate-400"></i>
                <p className="text-sm font-semibold text-slate-700">
                  กำลังใช้งานโหมดข้อความมาตรฐาน
                </p>
                <p className="text-xs text-slate-500 max-w-sm">
                  ระบบจะนำข้อความจากช่องกรอกด้านบนไปจัดรูปแบบการ์ดอีเมลมาตรฐานให้อัตโนมัติ หรือกดสลับเป็นโหมด{" "}
                  <strong>วางโค้ด HTML / AI Design</strong> เพื่อแก้ไขโค้ดเองพร้อมพรีวิว
                </p>
                <button
                  type="button"
                  onClick={() => setContentMode("html")}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <i className="fa-solid fa-code"></i>
                  <span>เปิด HTML Text Editor</span>
                </button>
              </div>
            )}

            {/* Live Preview Panel */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex flex-col">
              <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <i className="fa-solid fa-eye text-sky-400"></i>
                  <span>Live Preview ตัวอย่างอีเมลที่จะแสดงจริง</span>
                </div>
                <div className="inline-flex rounded-lg bg-slate-800 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPreviewViewport("desktop")}
                    className={`rounded-md px-2 py-1 font-medium cursor-pointer ${
                      previewViewport === "desktop"
                        ? "bg-sky-600 text-white"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    <i className="fa-solid fa-desktop mr-1"></i>
                    Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewViewport("mobile")}
                    className={`rounded-md px-2 py-1 font-medium cursor-pointer ${
                      previewViewport === "mobile"
                        ? "bg-sky-600 text-white"
                        : "text-slate-300 hover:text-white"
                    }`}
                  >
                    <i className="fa-solid fa-mobile-screen mr-1"></i>
                    Mobile
                  </button>
                </div>
              </div>

              <div className="border-b border-slate-200 bg-white px-4 py-2.5 text-xs space-y-1">
                <p className="font-bold text-slate-900 truncate">
                  หัวข้อ: {subject.trim() || "หัวข้ออีเมลตัวอย่าง"}
                </p>
                <p className="text-slate-600 truncate">
                  จาก: {senderName.trim() || "ชื่อผู้ส่ง"}{" "}
                  <span className="font-mono text-slate-400">
                    &lt;{senderEmail.trim() || "sender@company-verify.internal-test"}&gt;
                  </span>
                </p>
              </div>

              <div className="p-3 flex-1 flex justify-center bg-slate-200/70">
                <iframe
                  title="Live Email Template Preview"
                  srcDoc={liveFormPreviewHtml}
                  sandbox=""
                  className={`border border-slate-300 rounded-lg bg-white shadow-xs transition-all h-[430px] ${
                    previewViewport === "mobile" ? "w-[375px] max-w-full" : "w-full"
                  }`}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                resetForm();
              }}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 cursor-pointer"
            >
              <i className="fa-solid fa-floppy-disk mr-1.5"></i>
              <span>{editingTemplateId ? "บันทึกการแก้ไขเทมเพลต" : "บันทึกเทมเพลต"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCategoryFilter("all")}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
            categoryFilter === "all"
              ? "bg-slate-900 text-white border-slate-900"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }`}
        >
          ทั้งหมด ({templates.length})
        </button>
        {(Object.keys(CATEGORY_LABELS) as TemplateCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
              categoryFilter === cat
                ? "bg-sky-600 text-white border-sky-600"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {/* Main Split View: Template Selector + Employee Inbox Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left List */}
        <div className="lg:col-span-5 space-y-3">
          {filteredTemplates.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              <i className="fa-solid fa-envelope-open text-2xl mb-2 block text-slate-300"></i>
              ไม่มีเทมเพลตในหมวดหมู่ที่เลือก
            </div>
          ) : (
            filteredTemplates.map((tpl) => {
              const isSelected = activeTemplate?.id === tpl.id;
              return (
                <div
                  key={tpl.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedTemplateId(tpl.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedTemplateId(tpl.id);
                    }
                  }}
                  className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                    isSelected
                      ? "border-sky-500 bg-sky-50/70 ring-2 ring-sky-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        <i className="fa-solid fa-tag text-sky-600"></i>
                        {CATEGORY_LABELS[tpl.category]}
                      </span>
                      {tpl.isCustom && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                          สร้างเอง
                        </span>
                      )}
                      {tpl.htmlContent && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                          <i className="fa-solid fa-code text-[10px]"></i>
                          HTML
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          tpl.difficulty === "High"
                            ? "bg-rose-100 text-rose-700"
                            : tpl.difficulty === "Medium"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {DIFFICULTY_LABELS[tpl.difficulty]}
                      </span>
                      {canManageTemplates && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditTemplate(tpl);
                            }}
                            title={
                              tpl.isCustom
                                ? "แก้ไขเทมเพลตนี้"
                                : "คัดลอกไปปรับโค้ด HTML"
                            }
                            aria-label={`แก้ไขเทมเพลต ${tpl.title}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer"
                          >
                            <i className="fa-solid fa-pen text-[11px]"></i>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteTemplate(tpl);
                            }}
                            title="ลบเทมเพลตนี้"
                            aria-label={`ลบเทมเพลต ${tpl.title}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                          >
                            <i className="fa-solid fa-trash-can text-[11px]"></i>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <h3 className="font-bold text-sm text-slate-900">
                    {tpl.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 truncate">
                    <i className="fa-regular fa-envelope mr-1"></i>
                    {tpl.senderName} ({tpl.senderEmail})
                  </p>
                </div>
              );
            })
          )}
        </div>

        {/* Right Interactive Inbox Simulator */}
        <div className="lg:col-span-7 space-y-4">
          {!activeTemplate ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              <i className="fa-solid fa-inbox text-2xl mb-2 block text-slate-300"></i>
              กรุณาเลือกหรือสร้างเทมเพลตเพื่อจำลองกล่องข้อความพนักงาน
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
              {/* Simulated Webmail Toolbar */}
              <div className="bg-slate-900 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <i className="fa-solid fa-inbox text-sky-400"></i>
                  <span>ตัวอย่างกล่องข้อความพนักงาน (Simulation Sandbox)</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRedFlags((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      showRedFlags
                        ? "bg-amber-500 text-slate-950"
                        : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                    }`}
                  >
                    <i className="fa-solid fa-magnifying-glass-chart"></i>
                    <span>
                      {showRedFlags
                        ? "ซ่อนจุดสังเกต Red Flags"
                        : "เปิดโหมดวิเคราะห์จุดสังเกต"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleReportPhishing()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    <i className="fa-solid fa-flag"></i>
                    <span>รายงานอีเมลต้องสงสัย</span>
                  </button>
                </div>
              </div>

              {/* Email Header */}
              <div className="p-5 border-b border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      {activeTemplate.subject}
                    </h2>
                    {activeTemplate.isCustom && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                        สร้างเอง
                      </span>
                    )}
                  </div>
                  {canManageTemplates && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTemplate(activeTemplate)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer"
                      >
                        <i className="fa-solid fa-pen"></i>
                        <span>
                          {activeTemplate.isCustom
                            ? "แก้ไข HTML / ข้อความ"
                            : "คัดลอกไปปรับ HTML"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTemplate(activeTemplate)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <i className="fa-solid fa-trash-can"></i>
                        <span>ลบเทมเพลต</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-slate-700 font-bold">
                      <i className="fa-solid fa-user"></i>
                    </span>
                    <div>
                      <p className="font-semibold text-slate-800">
                        {activeTemplate.senderName}
                      </p>
                      <p
                        className={`font-mono ${
                          showRedFlags
                            ? "text-rose-600 font-semibold bg-rose-50 px-1.5 py-0.5 rounded"
                            : "text-slate-500"
                        }`}
                      >
                        &lt;{activeTemplate.senderEmail}&gt;
                      </p>
                    </div>
                  </div>
                  <span className="text-slate-400">
                    ถึง: พนักงานองค์กร (Simulation)
                  </span>
                </div>
              </div>

              {/* Email Body */}
              {activeTemplate.htmlContent?.trim() ? (
                <div className="bg-slate-100/70">
                  <div className="p-3">
                    <iframe
                      title={`ตัวอย่างอีเมล ${activeTemplate.title}`}
                      srcDoc={activeInboxPreviewHtml}
                      sandbox=""
                      className="w-full h-[460px] rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                  <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-mono text-slate-400 break-all">
                      ลิงก์จำลองปลายทาง: {activeTemplate.simulatedUrl}
                    </p>
                    <button
                      type="button"
                      onClick={handleSimulateClick}
                      className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 shadow-xs cursor-pointer"
                    >
                      <i className="fa-solid fa-arrow-up-right-from-square"></i>
                      <span>ทดสอบคลิกลิงก์ ({activeTemplate.ctaLabel})</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-6 space-y-4 text-sm text-slate-700 leading-relaxed">
                  {activeTemplate.bodyParagraphs.map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleSimulateClick}
                      className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 shadow-xs cursor-pointer"
                    >
                      <i className="fa-solid fa-arrow-up-right-from-square"></i>
                      <span>{activeTemplate.ctaLabel}</span>
                    </button>
                    <p className="mt-2 text-xs font-mono text-slate-400 break-all">
                      ลิงก์จำลองปลายทาง: {activeTemplate.simulatedUrl}
                    </p>
                  </div>
                </div>
              )}

              {/* Red Flags Inspector */}
              {showRedFlags && (
                <div className="border-t border-amber-200 bg-amber-50/70 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-amber-900 flex items-center gap-2">
                      <i className="fa-solid fa-triangle-exclamation text-amber-600"></i>
                      <span>
                        จุดสังเกตความผิดปกติ (Red Flags) สำหรับสอนพนักงาน
                      </span>
                    </h3>
                    <span className="text-[11px] font-semibold text-amber-800">
                      {activeTemplate.isoControlRef}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {activeTemplate.redFlags.map((flag) => (
                      <div
                        key={flag.id}
                        className="rounded-xl border border-amber-200 bg-white p-3 text-xs"
                      >
                        <p className="font-bold text-slate-900 flex items-center gap-1.5">
                          <i className="fa-solid fa-flag text-rose-500"></i>
                          <span>{flag.label}</span>
                        </p>
                        <p className="text-slate-600 mt-1">{flag.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
