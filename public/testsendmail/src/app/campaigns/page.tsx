"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { useSimulation } from "@/context/SimulationContext";
import { calculateOverallMetrics } from "@/lib/metrics";
import {
  DEFAULT_EMAIL_SETTINGS,
  EmailDeliverySettings,
  ServerEmailDefaults,
  fetchServerEmailDefaults,
  isEmailSettingsConfigured,
  loadEmailSettings,
} from "@/lib/emailSender";
import {
  EmailSettingsModal,
  SendRealEmailModal,
} from "@/components/EmailDeliveryModals";
import {
  showConfirmAlert,
  showSuccessAlert,
  showToast,
  showWarningAlert,
} from "@/lib/alerts";
import {
  ALL_DEPARTMENTS,
  Campaign,
  CampaignStatus,
  ComplianceStandard,
  DEPARTMENT_LABELS,
  Department,
} from "@/types/simulation";

const CAMPAIGN_STATUS_BADGE: Record<
  CampaignStatus,
  { label: string; style: string; icon: string }
> = {
  Draft: {
    label: "ฉบับร่าง (Draft)",
    style: "bg-slate-100 text-slate-700 border-slate-200",
    icon: "fa-regular fa-file-lines",
  },
  Active: {
    label: "กำลังทดสอบ (Active)",
    style: "bg-sky-50 text-sky-700 border-sky-200",
    icon: "fa-solid fa-tower-broadcast",
  },
  Completed: {
    label: "เสร็จสิ้น (Completed)",
    style: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: "fa-solid fa-circle-check",
  },
};

export default function CampaignsPage() {
  const { hasPermission } = useAuth();
  const {
    campaigns,
    templates,
    telemetry,
    recipients,
    createCampaign,
    deleteCampaign,
    launchCampaignSimulation,
    simulateActivityTick,
    recordSentEmailTargets,
  } = useSimulation();

  const canManageCampaigns = hasPermission("manage_campaigns");
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [emailSettings, setEmailSettings] = useState<EmailDeliverySettings>(
    DEFAULT_EMAIL_SETTINGS
  );
  const [serverDefaults, setServerDefaults] = useState<ServerEmailDefaults>({
    appsScript: false,
    brevo: false,
    resend: false,
  });
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [sendingCampaign, setSendingCampaign] = useState<Campaign | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      if (cancelled) return;
      setEmailSettings(loadEmailSettings());
      const defaults = await fetchServerEmailDefaults();
      if (!cancelled) {
        setServerDefaults(defaults);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const emailConfigured = isEmailSettingsConfigured(
    emailSettings,
    serverDefaults
  );

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [scheduledDate, setScheduledDate] = useState("2026-12-15");
  const [openWindowPreset, setOpenWindowPreset] = useState<string>("24");
  const [customOpenHours, setCustomOpenHours] = useState<string>("24");
  const [selectedDepartments, setSelectedDepartments] = useState<Department[]>([
    "Finance",
    "HR",
    "Sales",
  ]);
  const [standards, setStandards] = useState<ComplianceStandard[]>([
    "ISO 27001",
    "NIST CSF",
  ]);

  const templateMap = useMemo(
    () => new Map(templates.map((t) => [t.id, t])),
    [templates]
  );

  const toggleDepartment = (dept: Department) => {
    setSelectedDepartments((prev) =>
      prev.includes(dept) ? prev.filter((d) => d !== dept) : [...prev, dept]
    );
  };

  const toggleStandard = (std: ComplianceStandard) => {
    setStandards((prev) =>
      prev.includes(std) ? prev.filter((s) => s !== std) : [...prev, std]
    );
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedDepartments.length === 0 || !templateId) {
      await showWarningAlert(
        "กรุณากรอกข้อมูลแคมเปญให้ครบ",
        "ต้องระบุชื่อแคมเปญ เลือกเทมเพลต และเลือกแผนกเป้าหมายอย่างน้อย 1 แผนก"
      );
      return;
    }

    const parsedHours =
      openWindowPreset === "none"
        ? undefined
        : openWindowPreset === "custom"
          ? Number(customOpenHours)
          : Number(openWindowPreset);
    const openWindowHours =
      parsedHours && Number.isFinite(parsedHours) && parsedHours > 0
        ? parsedHours
        : undefined;

    const created = createCampaign({
      name: name.trim(),
      description:
        description.trim() ||
        "แคมเปญทดสอบความตระหนักรู้ภัยคุกคามทางอีเมลภายในองค์กร",
      templateId,
      targetDepartments: selectedDepartments,
      scheduledDate,
      openWindowHours,
      standardsTag: standards.length > 0 ? standards : ["ISO 27001"],
    });

    setName("");
    setDescription("");

    await showSuccessAlert(
      "สร้างแคมเปญทดสอบสำเร็จ",
      `แคมเปญ "<strong>${created.name}</strong>" ถูกสร้างในสถานะ Draft แล้ว สามารถกดปุ่ม "เริ่มจำลองการส่ง" เพื่อสร้างข้อมูลทดสอบได้ทันที`
    );
  };

  const handleLaunchSimulation = async (campaignId: string, title: string) => {
    const res = await showConfirmAlert(
      "เริ่มจำลองแคมเปญทดสอบ?",
      `ระบบจะจำลองการส่งอีเมลทดสอบไปยังกลุ่มเป้าหมายของแคมเปญ "<strong>${title}</strong>" ใน Sandbox ภายใน (ไม่มีการส่งอีเมลออกภายนอก)`,
      "เริ่มการจำลอง",
      "ยกเลิก"
    );
    if (res.isConfirmed) {
      const count = launchCampaignSimulation(campaignId);
      await showSuccessAlert(
        "เปิดใช้งานแคมเปญจำลองแล้ว",
        count > 0
          ? `สร้างบันทึกการติดตามผลจำลองสำหรับพนักงานจำนวน ${count} รายเรียบร้อยแล้ว`
          : "เปลี่ยนสถานะแคมเปญเป็นกำลังทดสอบ (Active) เรียบร้อยแล้ว"
      );
    }
  };

  const handleDeleteCampaign = async (
    campaignId: string,
    campaignName: string,
    targetCount: number
  ) => {
    const res = await showConfirmAlert(
      "ยืนยันการลบแคมเปญทดสอบ?",
      `ต้องการลบแคมเปญ "<strong>${campaignName}</strong>" รวมถึงบันทึกผลทดสอบที่เกี่ยวข้อง (${targetCount} รายการ) ออกจากระบบใช่หรือไม่`,
      "ลบแคมเปญ",
      "ยกเลิก"
    );
    if (res.isConfirmed) {
      deleteCampaign(campaignId);
      showToast(`ลบแคมเปญ "${campaignName}" เรียบร้อยแล้ว`, "success");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            จัดการแคมเปญทดสอบ Phishing Simulation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            ออกแบบรอบการทดสอบ เลือกเทมเพลตภาษาไทย กำหนดกลุ่มเป้าหมายแยกตามแผนก และจำลองผลลัพธ์อย่างปลอดภัย
          </p>
        </div>
        {canManageCampaigns && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-xs cursor-pointer ${
                emailConfigured
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
              }`}
            >
              <i className="fa-solid fa-envelope-circle-check"></i>
              <span>
                {emailConfigured
                  ? "ช่องทางส่งเมล: พร้อมใช้งาน"
                  : "ตั้งค่าส่งเมลจริง (ฟรี)"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                nameInputRef.current?.focus();
                nameInputRef.current?.scrollIntoView({
                  behavior: "smooth",
                  block: "center",
                });
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 shadow-xs cursor-pointer"
            >
              <i className="fa-solid fa-plus"></i>
              <span>สร้างแคมเปญทดสอบใหม่</span>
            </button>
          </div>
        )}
      </div>

      {/* Create Campaign Form */}
      {!canManageCampaigns ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <i className="fa-solid fa-lock mr-2"></i>
          บัญชีปัจจุบันของคุณสามารถดูผลแคมเปญได้เท่านั้น การสร้าง เริ่มจำลอง หรือลบแคมเปญจำกัดเฉพาะ Admin และ Security Analyst
        </div>
      ) : (
        <form
          onSubmit={handleCreateCampaign}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-plus-circle text-sky-600"></i>
              <span>สร้างแคมเปญทดสอบใหม่</span>
            </h2>
            <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
              <i className="fa-solid fa-shield-halved mr-1"></i>
              Safe Internal Sandbox
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ชื่อแคมเปญทดสอบ *
              </label>
              <input
                ref={nameInputRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น ทดสอบความตระหนักรู้ประจำไตรมาส 1/2027"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-sky-500 focus:outline-none"
              />
            </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              วันที่กำหนดทดสอบ
            </label>
            <input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              เลือกเทมเพลตอีเมลจำลอง *
            </label>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ระยะเวลาเปิดอ่านอีเมล (ก่อนบันทึก Log ไม่อ่าน)
            </label>
            <div className="flex gap-2">
              <select
                value={openWindowPreset}
                onChange={(e) => setOpenWindowPreset(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white"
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
                  className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              )}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              วัตถุประสงค์ / คำอธิบายแคมเปญ
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="ระบุเป้าหมายการวัดผลและกลุ่มงาน..."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="block text-xs font-semibold text-slate-700">
                แผนกเป้าหมาย ({selectedDepartments.length} แผนก) *
              </label>
              <button
                type="button"
                onClick={() =>
                  setSelectedDepartments(
                    selectedDepartments.length === ALL_DEPARTMENTS.length
                      ? []
                      : [...ALL_DEPARTMENTS]
                  )
                }
                className="text-[11px] font-semibold text-sky-600 hover:text-sky-800 cursor-pointer"
              >
                {selectedDepartments.length === ALL_DEPARTMENTS.length
                  ? "ล้างการเลือก"
                  : "เลือกทุกแผนก"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_DEPARTMENTS.map((dept) => {
                const active = selectedDepartments.includes(dept);
                return (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => toggleDepartment(dept)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? "border-sky-600 bg-sky-50 text-sky-700"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <i
                      className={`fa-solid ${
                        active ? "fa-square-check" : "fa-regular fa-square"
                      } mr-1.5`}
                    ></i>
                    {DEPARTMENT_LABELS[dept]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              มาตรฐานอ้างอิงเพื่อจัดเก็บหลักฐาน
            </label>
            <div className="flex flex-wrap gap-2">
              {(["ISO 27001", "NIST CSF"] as ComplianceStandard[]).map(
                (std) => {
                  const active = standards.includes(std);
                  return (
                    <button
                      key={std}
                      type="button"
                      onClick={() => toggleStandard(std)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <i className="fa-solid fa-shield-halved mr-1.5"></i>
                      {std}
                    </button>
                  );
                }
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 shadow-xs cursor-pointer"
          >
            <i className="fa-solid fa-paper-plane"></i>
            <span>บันทึกแคมเปญทดสอบ</span>
          </button>
        </div>
      </form>
      )}

      {/* Campaign List */}
      <div className="space-y-4">
        {campaigns.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
            <i className="fa-solid fa-folder-open text-2xl mb-2 block text-slate-300"></i>
            ยังไม่มีแคมเปญทดสอบในระบบ กรุณาสร้างแคมเปญทดสอบใหม่ด้านบน
          </div>
        ) : (
          campaigns.map((cmp) => {
          const tpl = templateMap.get(cmp.templateId);
          const records = telemetry.filter((r) => r.campaignId === cmp.id);
          const metrics = calculateOverallMetrics(records);
          const badge = CAMPAIGN_STATUS_BADGE[cmp.status];

          return (
            <div
              key={cmp.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.style}`}
                    >
                      <i className={badge.icon}></i>
                      {badge.label}
                    </span>
                    {cmp.standardsTag.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600"
                      >
                        {tag}
                      </span>
                    ))}
                    <span className="text-xs text-slate-400">
                      กำหนดการ: {cmp.scheduledDate}
                    </span>
                    {cmp.openWindowHours && cmp.openWindowHours > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        <i className="fa-regular fa-clock"></i>
                        เปิดอ่านภายใน {cmp.openWindowHours} ชม.
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {cmp.name}
                  </h3>
                  <p className="text-xs text-slate-600">{cmp.description}</p>
                  <p className="text-xs text-slate-500">
                    <i className="fa-solid fa-envelope-open-text mr-1.5 text-sky-600"></i>
                    เทมเพลต: <strong>{tpl?.title ?? cmp.templateId}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canManageCampaigns && (
                    <button
                      type="button"
                      onClick={() => setSendingCampaign(cmp)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-700 cursor-pointer"
                    >
                      <i className="fa-solid fa-paper-plane"></i>
                      <span>ส่งอีเมลจริง</span>
                    </button>
                  )}

                  {canManageCampaigns && cmp.status === "Draft" && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleLaunchSimulation(cmp.id, cmp.name)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <i className="fa-solid fa-play"></i>
                      <span>เริ่มจำลองการส่ง</span>
                    </button>
                  )}

                  {canManageCampaigns && cmp.status === "Active" && (
                    <button
                      type="button"
                      onClick={() => {
                        const updated = simulateActivityTick(cmp.id);
                        showToast(
                          updated > 0
                            ? `อัปเดตผลจำลองเพิ่ม ${updated} รายการ`
                            : "พนักงานทุกคนในแคมเปญนี้มีสถานะล่าสุดแล้ว",
                          updated > 0 ? "info" : "warning"
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <i className="fa-solid fa-bolt text-amber-500"></i>
                      <span>จำลองเหตุการณ์เพิ่ม</span>
                    </button>
                  )}

                  <Link
                    href={`/training/?template=${encodeURIComponent(cmp.templateId)}&campaign=${encodeURIComponent(cmp.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                  >
                    <i className="fa-solid fa-arrow-up-right-from-square"></i>
                    <span>ทดสอบลิงก์แจ้งเตือนและอบรม</span>
                  </Link>

                  {canManageCampaigns && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleDeleteCampaign(
                          cmp.id,
                          cmp.name,
                          records.length
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <i className="fa-solid fa-trash-can"></i>
                      <span>ลบแคมเปญ</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Campaign Telemetry Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-slate-100 text-xs">
                <div className="rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">กลุ่มเป้าหมาย</span>
                  <p className="text-base font-bold text-slate-900 mt-0.5">
                    {metrics.totalTargets} คน
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">เปิดอ่าน</span>
                  <p className="text-base font-bold text-sky-700 mt-0.5">
                    {metrics.openRate}%
                  </p>
                </div>
                <div className="rounded-xl bg-orange-50/70 p-3">
                  <span className="text-orange-700">ไม่อ่าน (เกินกำหนด)</span>
                  <p className="text-base font-bold text-orange-700 mt-0.5">
                    {metrics.unopenedExpiredCount} คน
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">คลิกลิงก์</span>
                  <p className="text-base font-bold text-amber-600 mt-0.5">
                    {metrics.clickRate}%
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">กรอกข้อมูลจำลอง</span>
                  <p className="text-base font-bold text-rose-600 mt-0.5">
                    {metrics.formRate}%
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <span className="text-slate-500">รายงานต้องสงสัย</span>
                  <p className="text-base font-bold text-emerald-600 mt-0.5">
                    {metrics.reportRate}%
                  </p>
                </div>
              </div>
            </div>
          );
        })
        )}
      </div>

      <EmailSettingsModal
        key={settingsModalOpen ? "settings-open" : "settings-closed"}
        open={settingsModalOpen}
        settings={emailSettings}
        onClose={() => setSettingsModalOpen(false)}
        onSaved={(next) => setEmailSettings(next)}
      />

      <SendRealEmailModal
        key={sendingCampaign?.id ?? "send-closed"}
        open={Boolean(sendingCampaign)}
        campaign={sendingCampaign}
        template={
          sendingCampaign ? templateMap.get(sendingCampaign.templateId) : undefined
        }
        recipients={recipients}
        settings={emailSettings}
        serverDefaults={serverDefaults}
        onClose={() => setSendingCampaign(null)}
        onOpenSettings={() => {
          setSendingCampaign(null);
          setSettingsModalOpen(true);
        }}
        onSentRecorded={(campaignId, targets, openWindowHours) => {
          recordSentEmailTargets(campaignId, targets, openWindowHours);
        }}
      />
    </div>
  );
}
