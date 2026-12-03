"use client";

import React, { useMemo } from "react";
import { useSimulation } from "@/context/SimulationContext";
import {
  buildComplianceCsv,
  calculateDepartmentMetrics,
  calculateOverallMetrics,
} from "@/lib/metrics";
import { showSuccessAlert } from "@/lib/alerts";

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function CompliancePage() {
  const { campaigns, templates, telemetry } = useSimulation();

  const overall = useMemo(
    () => calculateOverallMetrics(telemetry),
    [telemetry]
  );

  const departmentMetrics = useMemo(
    () => calculateDepartmentMetrics(telemetry),
    [telemetry]
  );

  const controlMappings = useMemo(
    () => [
      {
        standard: "ISO/IEC 27001:2022",
        controlId: "A.6.3 & Clause 7.3",
        title: "Information security awareness, education and training",
        evidence: `ผลการจำลอง Phishing ${campaigns.length} แคมเปญ ครอบคลุม ${overall.totalTargets} บันทึกการทดสอบ และอัตราการผ่านอบรม ${overall.trainingRate}%`,
        passed: overall.trainingRate >= 50,
      },
      {
        standard: "NIST CSF 2.0",
        controlId: "PR.AT-01",
        title: "Personnel are provided with awareness and training",
        evidence: `คอร์ส Security Awareness และแบบทดสอบหลังคลิกลิงก์ (Click Rate ปัจจุบัน ${overall.clickRate}%)`,
        passed: overall.totalTargets > 0,
      },
      {
        standard: "NIST CSF 2.0",
        controlId: "PR.AT-02",
        title:
          "Individuals in specialized roles are provided with role-based training",
        evidence: `แบบทดสอบเฉพาะกลุ่มฝ่ายบัญชีและการเงิน (BEC) และฝ่ายไอที รวมถึงการติดตามคะแนนรายแผนก`,
        passed: departmentMetrics.length >= 3,
      },
      {
        standard: "NIST CSF 2.0",
        controlId: "DE.CM-09",
        title:
          "Computing hardware and software, runtime environments, and their data are monitored",
        evidence: `อัตราการรายงานอีเมลต้องสงสัยโดยบุคลากร (Phishing Report Rate: ${overall.reportRate}%)`,
        passed: overall.reportRate >= 20,
      },
    ],
    [campaigns.length, departmentMetrics.length, overall]
  );

  const handleExportCsv = async () => {
    const csv = buildComplianceCsv(telemetry, campaigns, templates);
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerDownload(
      csv,
      `phishguard-audit-evidence-${dateStr}.csv`,
      "text/csv;charset=utf-8;"
    );
    await showSuccessAlert(
      "ดาวน์โหลดหลักฐาน CSV สำเร็จ",
      "ไฟล์ CSV รองรับภาษาไทย (UTF-8 BOM) พร้อมแนบประกอบการตรวจประเมิน ISO 27001 และ NIST CSF เรียบร้อยแล้ว"
    );
  };

  const handleExportJson = async () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      standards: ["ISO/IEC 27001:2022 (A.6.3, Clause 7.3)", "NIST CSF 2.0 (PR.AT-01, PR.AT-02, DE.CM-09)"],
      overallMetrics: overall,
      departmentMetrics,
      campaigns,
      controlMappings,
    };
    const dateStr = new Date().toISOString().slice(0, 10);
    triggerDownload(
      JSON.stringify(payload, null, 2),
      `phishguard-audit-pack-${dateStr}.json`,
      "application/json;charset=utf-8;"
    );
    await showSuccessAlert(
      "ดาวน์โหลดชุดข้อมูล JSON Audit Pack สำเร็จ",
      "สามารถนำไฟล์ JSON ไปใช้อ้างอิงในระบบ GRC หรือการตรวจประเมินความมั่นคงปลอดภัยได้ทันที"
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            ศูนย์หลักฐานและรายงานมาตรฐานองค์กร
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            สรุปผลลัพธ์จากระบบทดสอบ Phishing Simulation เพื่อใช้เป็นหลักฐานประกอบการตรวจประเมิน ISO/IEC 27001 และ NIST CSF
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <i className="fa-solid fa-print text-slate-600"></i>
            <span>พิมพ์ / บันทึกเป็น PDF</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
          >
            <i className="fa-solid fa-file-csv"></i>
            <span>ส่งออก CSV (Excel)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportJson()}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <i className="fa-solid fa-file-code"></i>
            <span>ส่งออก JSON Audit Pack</span>
          </button>
        </div>
      </div>

      {/* Executive Compliance Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            จำนวนแคมเปญที่บันทึก
          </p>
          <p className="text-3xl font-bold text-slate-900 mt-2">
            {campaigns.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            ครอบคลุมเทมเพลต {templates.length} รูปแบบ
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            อัตราการรายงานภัยคุกคาม
          </p>
          <p className="text-3xl font-bold text-emerald-600 mt-2">
            {overall.reportRate}%
          </p>
          <p className="text-xs text-slate-500 mt-1">
            ตัวชี้วัดการมีส่วนร่วมตรวจจับ (DE.CM)
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            อัตราการผ่านอบรมแก้ไขจุดอ่อน
          </p>
          <p className="text-3xl font-bold text-sky-600 mt-2">
            {overall.trainingRate}%
          </p>
          <p className="text-xs text-slate-500 mt-1">
            หลักฐานประกอบ ISO 27001 A.6.3
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">
            คะแนนความพร้อมองค์กร
          </p>
          <p className="text-3xl font-bold text-slate-900 mt-2">
            {overall.awarenessScore} / 100
          </p>
          <p className="text-xs text-slate-500 mt-1">
            คำนวณจากพฤติกรรมจริงในแคมเปญ
          </p>
        </div>
      </section>

      {/* Standards Mapping Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <i className="fa-solid fa-shield-halved text-sky-600"></i>
            <span>ตารางเชื่อมโยงข้อกำหนดมาตรฐาน (Control Mapping Matrix)</span>
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">มาตรฐาน</th>
                <th className="px-5 py-3 text-left font-semibold">รหัสควบคุม</th>
                <th className="px-5 py-3 text-left font-semibold">ข้อกำหนดและหลักฐานในระบบ</th>
                <th className="px-5 py-3 text-left font-semibold">สถานะความพร้อม</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {controlMappings.map((item) => (
                <tr key={item.controlId} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4 font-semibold text-slate-900 whitespace-nowrap">
                    {item.standard}
                  </td>
                  <td className="px-5 py-4 font-mono text-xs font-bold text-sky-700 whitespace-nowrap">
                    {item.controlId}
                  </td>
                  <td className="px-5 py-4">
                    <p className="font-semibold text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-600 mt-1">
                      {item.evidence}
                    </p>
                  </td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                        item.passed
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      <i
                        className={`fa-solid ${
                          item.passed
                            ? "fa-circle-check"
                            : "fa-triangle-exclamation"
                        }`}
                      ></i>
                      {item.passed
                        ? "มีหลักฐานพร้อมตรวจ"
                        : "ควรเพิ่มการอบรม"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Department Audit Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-6 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <i className="fa-solid fa-table-list text-sky-600"></i>
            <span>สรุปสถิติรายแผนกสำหรับแนบรายงาน Audit</span>
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">แผนก</th>
                <th className="px-5 py-3 text-right font-semibold">กลุ่มตัวอย่าง</th>
                <th className="px-5 py-3 text-right font-semibold">เปิดอ่าน</th>
                <th className="px-5 py-3 text-right font-semibold">คลิกลิงก์</th>
                <th className="px-5 py-3 text-right font-semibold">กรอกข้อมูลจำลอง</th>
                <th className="px-5 py-3 text-right font-semibold">รายงานต้องสงสัย</th>
                <th className="px-5 py-3 text-right font-semibold">ผ่านอบรม</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {departmentMetrics.map((dept) => (
                <tr key={dept.department}>
                  <td className="px-5 py-3.5 font-semibold text-slate-900">
                    {dept.label}
                  </td>
                  <td className="px-5 py-3.5 text-right">{dept.totalTargets}</td>
                  <td className="px-5 py-3.5 text-right">{dept.openRate}%</td>
                  <td className="px-5 py-3.5 text-right text-amber-700 font-semibold">
                    {dept.clickRate}%
                  </td>
                  <td className="px-5 py-3.5 text-right text-rose-600 font-semibold">
                    {dept.formRate}%
                  </td>
                  <td className="px-5 py-3.5 text-right text-emerald-700 font-semibold">
                    {dept.reportRate}%
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold">
                    {dept.trainingRate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
