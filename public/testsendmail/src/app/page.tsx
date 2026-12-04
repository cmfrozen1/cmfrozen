"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSimulation } from "@/context/SimulationContext";
import {
  calculateDepartmentMetrics,
  calculateOverallMetrics,
} from "@/lib/metrics";
import {
  showConfirmAlert,
  showSuccessAlert,
  showToast,
  showWarningAlert,
} from "@/lib/alerts";
import {
  fetchTrackedEvents,
  fetchUnopenedLogs,
  fetchWorkerEvents,
  syncEmailSettings,
} from "@/lib/emailSender";
import {
  ALL_DEPARTMENTS,
  Department,
  STATUS_LABELS,
  SimulationStatus,
  getDepartmentLabel,
} from "@/types/simulation";

function formatDateTimeLocal(value?: string): string {
  if (!value) return "-";
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return value;
  return new Date(ms).toLocaleString("th-TH", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const STATUS_BADGE: Record<
  SimulationStatus,
  { bg: string; icon: string }
> = {
  not_opened: {
    bg: "bg-slate-100 text-slate-700 border-slate-200",
    icon: "fa-regular fa-envelope",
  },
  unopened_expired: {
    bg: "bg-orange-50 text-orange-800 border-orange-200",
    icon: "fa-solid fa-clock",
  },
  opened: {
    bg: "bg-sky-50 text-sky-700 border-sky-200",
    icon: "fa-regular fa-envelope-open",
  },
  clicked: {
    bg: "bg-amber-50 text-amber-800 border-amber-200",
    icon: "fa-solid fa-computer-mouse",
  },
  form_interacted: {
    bg: "bg-rose-50 text-rose-700 border-rose-200",
    icon: "fa-solid fa-keyboard",
  },
  reported: {
    bg: "bg-emerald-50 text-emerald-700 border-emerald-200",
    icon: "fa-solid fa-flag",
  },
};

export default function DashboardPage() {
  const {
    campaigns,
    telemetry,
    unopenedLogs,
    isHydrated,
    assignTraining,
    updateTelemetryStatus,
    simulateActivityTick,
    syncExternalTrackingEvents,
    syncUnopenedLogs,
    evaluateExpiredOpenWindows,
    refreshRemoteState,
    clearUnopenedLogs,
    removeTelemetryRecord,
    clearTelemetry,
  } = useSimulation();
  const [syncingEvents, setSyncingEvents] = useState(false);

  useEffect(() => {
    if (!isHydrated) return;
    void refreshRemoteState(true);
  }, [isHydrated, refreshRemoteState]);

  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("all");
  const [selectedDepartment, setSelectedDepartment] = useState<
    Department | "all"
  >("all");
  const [statusFilter, setStatusFilter] = useState<SimulationStatus | "all">(
    "all"
  );
  const [searchQuery, setSearchQuery] = useState("");

  const campaignScopedTelemetry = useMemo(() => {
    if (selectedCampaignId === "all") return telemetry;
    return telemetry.filter((r) => r.campaignId === selectedCampaignId);
  }, [telemetry, selectedCampaignId]);

  const scopedUnopenedLogs = useMemo(() => {
    if (selectedCampaignId === "all") return unopenedLogs;
    return unopenedLogs.filter((l) => l.campaignId === selectedCampaignId);
  }, [unopenedLogs, selectedCampaignId]);

  const overall = useMemo(
    () => calculateOverallMetrics(campaignScopedTelemetry),
    [campaignScopedTelemetry]
  );

  const departmentMetrics = useMemo(
    () => calculateDepartmentMetrics(campaignScopedTelemetry),
    [campaignScopedTelemetry]
  );

  const availableDepartments = useMemo(() => {
    const set = new Set<string>(ALL_DEPARTMENTS);
    for (const r of campaignScopedTelemetry) {
      if (r.department) set.add(r.department);
    }
    return Array.from(set);
  }, [campaignScopedTelemetry]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaignScopedTelemetry.filter((record) => {
      if (
        selectedDepartment !== "all" &&
        record.department !== selectedDepartment
      ) {
        return false;
      }
      if (statusFilter !== "all" && record.status !== statusFilter) {
        return false;
      }
      if (q) {
        const matchText =
          (record.name || "").toLowerCase().includes(q) ||
          (record.employeeCode || "").toLowerCase().includes(q) ||
          (record.email || "").toLowerCase().includes(q) ||
          (record.role || "").toLowerCase().includes(q);
        if (!matchText) return false;
      }
      return true;
    });
  }, [campaignScopedTelemetry, selectedDepartment, statusFilter, searchQuery]);

  const campaignMap = useMemo(
    () => new Map(campaigns.map((c) => [c.id, c.name])),
    [campaigns]
  );

  const handleAssignTraining = async (recordId: string, name: string) => {
    const res = await showConfirmAlert(
      "ส่งคอร์ส Security Awareness?",
      `ต้องการส่งคอร์สฝึกอบรมสั้นให้ <strong>${name}</strong> เพื่อเสริมทักษะการสังเกตอีเมลหลอกลวงใช่หรือไม่`,
      "มอบหมายคอร์สอบรม",
      "ยกเลิก"
    );
    if (res.isConfirmed) {
      assignTraining(recordId);
      await showSuccessAlert(
        "มอบหมายการฝึกอบรมแล้ว",
        `ระบบได้แจ้งเตือนคอร์ส Security Awareness ให้ ${name} เรียบร้อยแล้ว`
      );
    }
  };

  const handleSimulateActivity = () => {
    const targetCampaign =
      selectedCampaignId !== "all"
        ? selectedCampaignId
        : campaigns.find((c) => c.status === "Active")?.id ?? campaigns[0]?.id;

    if (!targetCampaign) return;
    const updated = simulateActivityTick(targetCampaign);
    if (updated > 0) {
      showToast(
        `อัปเดตเหตุการณ์จำลองจากพนักงานเพิ่ม ${updated} รายการ`,
        "info"
      );
    } else {
      showToast("ไม่มีรายการรออัปเดตเพิ่มเติมในแคมเปญนี้", "warning");
    }
  };

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedDepartment !== "all" ||
    statusFilter !== "all";

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedDepartment("all");
    setStatusFilter("all");
  };

  const handleClearTelemetry = async () => {
    if (campaignScopedTelemetry.length === 0) return;

    const isScoped = selectedCampaignId !== "all";
    const campaignName = isScoped
      ? (campaignMap.get(selectedCampaignId) ?? selectedCampaignId)
      : "ทุกแคมเปญ";

    const res = await showConfirmAlert(
      "เคลียร์รายงานพฤติกรรมและการฝึกอบรม?",
      `ต้องการล้างข้อมูลรายงานของ <strong>${campaignName}</strong> จำนวน <strong>${campaignScopedTelemetry.length}</strong> รายการ ออกจากตารางใช่หรือไม่`,
      "เคลียร์ข้อมูล",
      "ยกเลิก"
    );

    if (res.isConfirmed) {
      clearTelemetry(isScoped ? selectedCampaignId : undefined);
      handleResetFilters();
      showToast(
        isScoped
          ? `เคลียร์รายงานของแคมเปญ "${campaignName}" เรียบร้อยแล้ว`
          : "เคลียร์ข้อมูลรายงานพฤติกรรมและการฝึกอบรมทั้งหมดแล้ว",
        "success"
      );
    }
  };

  const handleSyncExternalEvents = async () => {
    const settings = await syncEmailSettings();
    const campaignScope =
      selectedCampaignId !== "all" ? selectedCampaignId : undefined;

    setSyncingEvents(true);
    try {
      const localExpiredCount = evaluateExpiredOpenWindows();
      const [workerRes, unopenedRes] = await Promise.all([
        fetchWorkerEvents(campaignScope),
        fetchUnopenedLogs(campaignScope),
      ]);
      const combinedEvents = [...workerRes.events];

      if (settings.appsScriptUrl.startsWith("https://script.google.com/")) {
        const gasRes = await fetchTrackedEvents(
          settings.appsScriptUrl,
          campaignScope
        );
        if (gasRes.ok) {
          combinedEvents.push(...gasRes.events);
        }
      }

      if (!workerRes.ok && combinedEvents.length === 0 && !unopenedRes.ok) {
        await showWarningAlert(
          "ซิงค์ข้อมูลไม่สำเร็จ",
          workerRes.error || "ไม่สามารถดึงเหตุการณ์จากเซิร์ฟเวอร์ได้"
        );
        return;
      }

      const applied = syncExternalTrackingEvents(combinedEvents);
      if (unopenedRes.ok && unopenedRes.logs.length > 0) {
        syncUnopenedLogs(unopenedRes.logs);
      }

      const totalUpdated = applied + localExpiredCount;
      showToast(
        totalUpdated > 0
          ? `ซิงค์ผลเปิดอ่าน/คลิก/อบรมและ Log ไม่อ่านเพิ่ม ${totalUpdated} รายการ`
          : "ข้อมูลผลลัพธ์เป็นปัจจุบันแล้ว",
        totalUpdated > 0 ? "success" : "info"
      );
    } finally {
      setSyncingEvents(false);
    }
  };

  const handleExportUnopenedLogsCsv = () => {
    if (scopedUnopenedLogs.length === 0) return;
    const headers = [
      "รหัสพนักงาน",
      "ชื่อ-นามสกุล",
      "อีเมล",
      "แผนก",
      "แคมเปญ",
      "ส่งเมลเมื่อ",
      "ครบกำหนดเปิดอ่าน",
      "บันทึก Log เมื่อ",
      "สถานะ",
    ];
    const rows = scopedUnopenedLogs.map((log) => [
      log.employeeCode,
      log.name,
      log.email,
      getDepartmentLabel(log.department),
      campaignMap.get(log.campaignId) ?? log.campaignId,
      formatDateTimeLocal(log.sentAt),
      formatDateTimeLocal(log.deadlineAt),
      formatDateTimeLocal(log.loggedAt),
      STATUS_LABELS[log.status],
    ]);
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csv =
      "\uFEFF" +
      [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `unopened-email-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("ส่งออก Log สถานะไม่อ่านเมลเป็นไฟล์ CSV แล้ว", "success");
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            ศูนย์ควบคุมและวัดผล Phishing Simulation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            ติดตามอัตราการเปิดอ่าน คลิกลิงก์ กรอกข้อมูลจำลอง และรายงานอีเมลต้องสงสัย แยกตามแผนกและรายบุคคล
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedCampaignId}
            onChange={(e) => setSelectedCampaignId(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs focus:border-sky-500 focus:outline-none"
            aria-label="เลือกแคมเปญ"
          >
            <option value="all">ทุกแคมเปญทดสอบ ({campaigns.length})</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={syncingEvents}
            onClick={() => void handleSyncExternalEvents()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
            title="ดึงข้อมูลพนักงานที่คลิกลิงก์หรือผ่านอบรมจาก Google Apps Script"
          >
            <i
              className={`fa-solid ${
                syncingEvents ? "fa-spinner fa-spin" : "fa-arrows-rotate"
              } text-emerald-600`}
            ></i>
            <span>{syncingEvents ? "กำลังซิงค์..." : "ซิงค์ผลจากเมลจริง"}</span>
          </button>

          <button
            type="button"
            onClick={handleSimulateActivity}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-bolt text-amber-500"></i>
            <span>จำลองพฤติกรรมเพิ่ม</span>
          </button>

          <Link
            href="/campaigns/"
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 shadow-xs transition-colors"
          >
            <i className="fa-solid fa-plus"></i>
            <span>สร้างแคมเปญทดสอบ</span>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              อัตราการเปิดอ่าน
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <i className="fa-solid fa-envelope-open"></i>
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold text-slate-900">
            {overall.openRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            เปิดอ่าน {overall.openedCount} จาก {overall.totalTargets} รายการ
          </p>
          {overall.unopenedExpiredCount > 0 && (
            <p className="mt-1 text-[11px] font-semibold text-orange-700">
              ไม่อ่านเกินกำหนด {overall.unopenedExpiredCount} รายการ
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              อัตราการคลิกลิงก์
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <i className="fa-solid fa-computer-mouse"></i>
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold text-amber-600">
            {overall.clickRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            คลิกลิงก์จำลอง {overall.clickedCount} รายการ
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              อัตราการกรอกข้อมูลจำลอง
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
              <i className="fa-solid fa-keyboard"></i>
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold text-rose-600">
            {overall.formRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            โต้ตอบแบบฟอร์ม {overall.formInteractedCount} รายการ (ไม่เก็บข้อมูลจริง)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              อัตราการรายงานอีเมล
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <i className="fa-solid fa-flag"></i>
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold text-emerald-600">
            {overall.reportRate}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            แจ้งทีม IT Security {overall.reportedCount} รายการ
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 text-white shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
              ดัชนีความพร้อมองค์กร
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
              <i className="fa-solid fa-shield-halved"></i>
            </span>
          </div>
          <p className="mt-3 text-3xl font-bold text-white">
            {overall.awarenessScore}
            <span className="text-base font-normal text-slate-400"> / 100</span>
          </p>
          <p className="mt-1 text-xs text-slate-300">
            ผ่านการอบรมแล้ว {overall.trainingRate}% ของเป้าหมาย
          </p>
        </div>
      </section>

      {/* Department Breakdown */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-building-user text-sky-600"></i>
              <span>ผลการวัดระดับความตระหนักรู้แยกตามแผนก</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              เปรียบเทียบอัตราการคลิกลิงก์ ความเสี่ยงในการกรอกข้อมูล และการรายงานอีเมลต้องสงสัยในแต่ละฝ่าย
            </p>
          </div>
          <Link
            href="/compliance/"
            className="text-xs font-semibold text-sky-600 hover:text-sky-700 inline-flex items-center gap-1.5"
          >
            <i className="fa-solid fa-file-shield"></i>
            <span>ดูหลักฐานมาตรฐาน ISO 27001 / NIST</span>
          </Link>
        </div>

        {departmentMetrics.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center text-sm text-slate-500">
            <i className="fa-solid fa-chart-simple text-2xl mb-2 block text-slate-300"></i>
            <p>ยังไม่มีข้อมูลผลการวัดระดับความตระหนักรู้แยกตามแผนก</p>
            <p className="text-xs text-slate-400 mt-1">
              กรุณาสร้างหรือเริ่มจำลองแคมเปญทดสอบในหน้า{" "}
              <Link href="/campaigns/" className="text-sky-600 font-semibold hover:underline">
                จัดการแคมเปญทดสอบ
              </Link>{" "}
              เพื่อแสดงผลสถิติรายแผนก
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {departmentMetrics.map((dept) => {
            const riskBadge =
              dept.riskLevel === "High"
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : dept.riskLevel === "Medium"
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200";
            const riskLabel =
              dept.riskLevel === "High"
                ? "ความเสี่ยงสูง - ควรอบรมเร่งด่วน"
                : dept.riskLevel === "Medium"
                  ? "ความเสี่ยงปานกลาง"
                  : "ความพร้อมดี";

            return (
              <div
                key={dept.department}
                className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900 text-sm">
                      {dept.label}
                    </h3>
                    <p className="text-xs text-slate-500">
                      กลุ่มตัวอย่าง {dept.totalTargets} รายการ | ผ่านอบรม{" "}
                      {dept.trainingRate}%
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${riskBadge}`}
                  >
                    <i className="fa-solid fa-gauge-high text-[11px]"></i>
                    {riskLabel}
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-600">เปิดอ่าน (Open)</span>
                      <span className="font-semibold text-slate-800">
                        {dept.openRate}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-500 transition-all"
                        style={{ width: `${dept.openRate}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-600">
                        คลิกลิงก์ (Click) / กรอกข้อมูล ({dept.formRate}%)
                      </span>
                      <span className="font-semibold text-amber-700">
                        {dept.clickRate}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-500 transition-all"
                        style={{ width: `${dept.clickRate}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-600">
                        รายงานอีเมลต้องสงสัย (Report)
                      </span>
                      <span className="font-semibold text-emerald-700">
                        {dept.reportRate}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${dept.reportRate}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </section>

      {/* Individual Employee Telemetry Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-users-viewfinder text-sky-600"></i>
              <span>รายงานพฤติกรรมและการฝึกอบรมรายบุคคล</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ตรวจสอบสถานะพนักงานแต่ละรายและส่งคอร์ส Security Awareness เพื่อปิดจุดอ่อน
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <i className="fa-solid fa-magnifying-glass text-slate-400 text-xs absolute left-3 top-1/2 -translate-y-1/2"></i>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อ, รหัส, ตำแหน่ง..."
                className="rounded-xl border border-slate-300 pl-8 pr-3 py-1.5 text-sm text-slate-700 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <select
              value={selectedDepartment}
              onChange={(e) =>
                setSelectedDepartment(e.target.value as Department | "all")
              }
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-700 bg-white"
              aria-label="กรองตามแผนก"
            >
              <option value="all">ทุกแผนก</option>
              {availableDepartments.map((d) => (
                <option key={d} value={d}>
                  {getDepartmentLabel(d)}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as SimulationStatus | "all")
              }
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-700 bg-white"
              aria-label="กรองตามสถานะ"
            >
              <option value="all">ทุกสถานะ</option>
              {(Object.keys(STATUS_LABELS) as SimulationStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                title="ล้างคำค้นหาและตัวกรอง"
              >
                <i className="fa-solid fa-filter-circle-xmark"></i>
                <span>ล้างตัวกรอง</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleClearTelemetry()}
              disabled={campaignScopedTelemetry.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              title="เคลียร์ข้อมูลรายงานพฤติกรรมและการฝึกอบรมรายบุคคล"
            >
              <i className="fa-solid fa-eraser"></i>
              <span>เคลียร์รายงาน</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">พนักงาน</th>
                <th className="px-5 py-3 text-left font-semibold">แผนก</th>
                <th className="px-5 py-3 text-left font-semibold">แคมเปญ</th>
                <th className="px-5 py-3 text-left font-semibold">พฤติกรรม</th>
                <th className="px-5 py-3 text-left font-semibold">
                  การฝึกอบรม
                </th>
                <th className="px-5 py-3 text-right font-semibold">
                  การจัดการ
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-slate-500"
                  >
                    <i className="fa-solid fa-folder-open text-2xl mb-2 block text-slate-300"></i>
                    {telemetry.length === 0 ? (
                      <div className="space-y-1">
                        <p>ยังไม่มีข้อมูลรายงานพฤติกรรมและการฝึกอบรมรายบุคคล</p>
                        <p className="text-xs text-slate-400">
                          กรุณาไปที่หน้า{" "}
                          <Link
                            href="/campaigns/"
                            className="text-sky-600 font-semibold hover:underline"
                          >
                            แคมเปญทดสอบ
                          </Link>{" "}
                          เพื่อสร้างและเริ่มจำลองการส่ง หรือนำเข้าผู้รับเข้าแคมเปญในหน้า{" "}
                          <Link
                            href="/import/"
                            className="text-sky-600 font-semibold hover:underline"
                          >
                            Import Mail
                          </Link>
                        </p>
                      </div>
                    ) : (
                      "ไม่พบข้อมูลพนักงานที่ตรงกับเงื่อนไขการค้นหา"
                    )}
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const badge =
                    STATUS_BADGE[emp.status] ?? STATUS_BADGE.not_opened;
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/80">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {emp.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {emp.employeeCode} · {emp.role}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">
                        {getDepartmentLabel(emp.department)}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 max-w-xs">
                        <span className="line-clamp-2">
                          {campaignMap.get(emp.campaignId) ?? emp.campaignId}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${badge.bg}`}
                        >
                          <i className={badge.icon}></i>
                          {STATUS_LABELS[emp.status]}
                        </span>
                        {emp.status === "not_opened" && emp.openDeadlineAt && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            ครบกำหนด: {formatDateTimeLocal(emp.openDeadlineAt)}
                          </p>
                        )}
                        {emp.status === "unopened_expired" &&
                          (emp.unopenedLoggedAt || emp.openDeadlineAt) && (
                            <p className="mt-1 text-[11px] text-orange-700">
                              เกินกำหนด: {formatDateTimeLocal(emp.openDeadlineAt || emp.unopenedLoggedAt)}
                            </p>
                          )}
                      </td>
                      <td className="px-5 py-3.5">
                        {emp.trainingCompleted ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <i className="fa-solid fa-circle-check"></i>
                            ผ่านอบรม ({emp.quizScore ?? 100}%)
                          </span>
                        ) : emp.trainingAssigned ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                            <i className="fa-solid fa-hourglass-half"></i>
                            รอดำเนินการอบรม
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">
                            ยังไม่มอบหมาย
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                        {!emp.trainingCompleted && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleAssignTraining(emp.id, emp.name)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer"
                          >
                            <i className="fa-solid fa-graduation-cap"></i>
                            <span>ส่งอบรม</span>
                          </button>
                        )}
                        {emp.status !== "reported" && (
                          <button
                            type="button"
                            onClick={() => {
                              updateTelemetryStatus(emp.id, "reported");
                              showToast(
                                `บันทึกว่า ${emp.name} รายงานอีเมลต้องสงสัยแล้ว`,
                                "success"
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                            title="จำลองการรายงานอีเมลต้องสงสัย"
                          >
                            <i className="fa-solid fa-flag text-emerald-600"></i>
                            <span>จำลอง Report</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await showConfirmAlert(
                              "เคลียร์รายการนี้?",
                              `ต้องการลบรายงานของ <strong>${emp.name}</strong> ออกจากตารางใช่หรือไม่`,
                              "ลบรายการ",
                              "ยกเลิก"
                            );
                            if (res.isConfirmed) {
                              removeTelemetryRecord(emp.id);
                              showToast(
                                `ลบรายงานของ ${emp.name} แล้ว`,
                                "success"
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                          title="ลบรายการนี้ออกจากรายงาน"
                        >
                          <i className="fa-solid fa-trash-can"></i>
                          <span>เคลียร์</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Separate Unopened Email Log Section */}
      <section className="rounded-2xl border border-orange-200 bg-white shadow-xs overflow-hidden">
        <div className="p-6 border-b border-orange-100 bg-orange-50/40 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-clock-rotate-left text-orange-600"></i>
              <span>Log สถานะไม่อ่านเมล (เกินกำหนดเวลาเปิดอ่าน)</span>
              <span className="inline-flex items-center rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-bold text-orange-800">
                {scopedUnopenedLogs.length} รายการ
              </span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              บันทึกอัตโนมัติเมื่อผู้รับไม่เปิดอ่านอีเมลทดสอบภายในระยะเวลาที่ตั้งไว้ (เช่น 24 ชั่วโมง) เพื่อใช้ติดตามผลและส่งซ้ำ
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingEvents}
              onClick={() => void handleSyncExternalEvents()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-white px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              <i
                className={`fa-solid ${
                  syncingEvents ? "fa-spinner fa-spin" : "fa-stopwatch"
                }`}
              ></i>
              <span>ตรวจสอบครบกำหนดตอนนี้</span>
            </button>

            <button
              type="button"
              onClick={handleExportUnopenedLogsCsv}
              disabled={scopedUnopenedLogs.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <i className="fa-solid fa-file-csv text-emerald-600"></i>
              <span>ส่งออก Log CSV</span>
            </button>

            <button
              type="button"
              disabled={scopedUnopenedLogs.length === 0}
              onClick={async () => {
                const isScoped = selectedCampaignId !== "all";
                const res = await showConfirmAlert(
                  "ล้าง Log สถานะไม่อ่านเมล?",
                  `ต้องการล้าง Log จำนวน <strong>${scopedUnopenedLogs.length}</strong> รายการใช่หรือไม่`,
                  "ล้าง Log",
                  "ยกเลิก"
                );
                if (res.isConfirmed) {
                  clearUnopenedLogs(isScoped ? selectedCampaignId : undefined);
                  showToast("ล้าง Log สถานะไม่อ่านเมลแล้ว", "success");
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <i className="fa-solid fa-trash-can"></i>
              <span>ล้าง Log</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">พนักงาน / อีเมล</th>
                <th className="px-5 py-3 text-left font-semibold">แผนก</th>
                <th className="px-5 py-3 text-left font-semibold">แคมเปญ</th>
                <th className="px-5 py-3 text-left font-semibold">ส่งเมลเมื่อ</th>
                <th className="px-5 py-3 text-left font-semibold">ครบกำหนดเปิดอ่าน</th>
                <th className="px-5 py-3 text-left font-semibold">บันทึก Log เมื่อ</th>
                <th className="px-5 py-3 text-left font-semibold">สถานะ</th>
                <th className="px-5 py-3 text-right font-semibold">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {scopedUnopenedLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-5 py-8 text-center text-xs text-slate-500"
                  >
                    <i className="fa-regular fa-clock text-xl mb-2 block text-slate-300"></i>
                    ยังไม่มีรายการไม่อ่านเมลเกินกำหนดในขณะนี้ (ระบบจะบันทึกอัตโนมัติเมื่อผู้รับไม่เปิดอ่านภายในเวลาที่กำหนด)
                  </td>
                </tr>
              ) : (
                scopedUnopenedLogs.map((log) => (
                  <tr key={`${log.id}-${log.recordId}-${log.email}`} className="hover:bg-orange-50/30">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{log.name}</p>
                      <p className="text-xs text-slate-500 font-mono">
                        {log.employeeCode} · {log.email}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      {getDepartmentLabel(log.department)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600 max-w-xs">
                      <span className="line-clamp-2">
                        {campaignMap.get(log.campaignId) ?? log.campaignId}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTimeLocal(log.sentAt)}
                    </td>
                    <td className="px-5 py-3 text-xs text-orange-700 font-medium whitespace-nowrap">
                      {formatDateTimeLocal(log.deadlineAt)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600 whitespace-nowrap">
                      {formatDateTimeLocal(log.loggedAt)}
                    </td>
                    <td className="px-5 py-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-800 whitespace-nowrap">
                        <i className="fa-solid fa-clock"></i>
                        {STATUS_LABELS[log.status]}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          clearUnopenedLogs(undefined, log.id);
                          showToast(`ลบ Log ของ ${log.email} แล้ว`, "success");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <i className="fa-solid fa-trash-can"></i>
                        <span>ลบ</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
