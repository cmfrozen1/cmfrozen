"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AWARENESS_MODULES, AWARENESS_QUIZ } from "@/data/seedData";
import { useSimulation } from "@/context/SimulationContext";
import {
  showSuccessAlert,
  showTeachableMomentAlert,
  showWarningAlert,
} from "@/lib/alerts";
import { loadEmailSettings, sendTrackingBeacon } from "@/lib/emailSender";
import { Department, getDepartmentLabel } from "@/types/simulation";

function TrainingContent() {
  const searchParams = useSearchParams();
  const templateParam = searchParams.get("template");
  const campaignParam = searchParams.get("campaign");
  const empParam = searchParams.get("emp");
  const nameParam = searchParams.get("name");
  const emailParam = searchParams.get("email");
  const codeParam = searchParams.get("code");
  const deptParam = searchParams.get("dept");
  const modeParam = searchParams.get("mode");

  const {
    templates,
    telemetry,
    isHydrated,
    updateTelemetryStatus,
    upsertTelemetryInteraction,
    completeTraining,
  } = useSimulation();

  const [manualTemplateId, setManualTemplateId] = useState<string | null>(null);
  const selectedTemplateId = useMemo(() => {
    if (manualTemplateId && templates.some((t) => t.id === manualTemplateId)) {
      return manualTemplateId;
    }
    if (templateParam && templates.some((t) => t.id === templateParam)) {
      return templateParam;
    }
    return templates[0]?.id ?? "";
  }, [manualTemplateId, templateParam, templates]);

  const [manualEmployeeId, setManualEmployeeId] = useState<string | null>(null);
  const selectedEmployeeId = useMemo(() => {
    if (manualEmployeeId && telemetry.some((t) => t.id === manualEmployeeId)) {
      return manualEmployeeId;
    }
    if (empParam && telemetry.some((t) => t.id === empParam)) {
      return empParam;
    }
    if (emailParam) {
      const byEmail = telemetry.find(
        (t) =>
          t.email.toLowerCase() === emailParam.toLowerCase() &&
          (!campaignParam || t.campaignId === campaignParam)
      );
      if (byEmail) return byEmail.id;
    }
    return (
      telemetry.find((t) => !t.trainingCompleted)?.id ?? telemetry[0]?.id ?? ""
    );
  }, [manualEmployeeId, empParam, emailParam, campaignParam, telemetry]);

  // Non-recording form check demonstration state (inputs are NEVER read or persisted)
  const [showFormSimulation, setShowFormSimulation] = useState(false);

  // Quiz state
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [quizResult, setQuizResult] = useState<{
    score: number;
    passed: boolean;
  } | null>(null);

  const triggeredInitialPopup = useRef(false);
  const recordedClickRef = useRef(false);

  const activeTemplate = useMemo(
    () =>
      templates.find((t) => t.id === selectedTemplateId) ?? templates[0],
    [templates, selectedTemplateId]
  );

  const activeEmployee = useMemo(
    () => telemetry.find((e) => e.id === selectedEmployeeId) ?? telemetry[0],
    [telemetry, selectedEmployeeId]
  );

  useEffect(() => {
    if (
      modeParam === "clicked" &&
      activeTemplate &&
      !triggeredInitialPopup.current
    ) {
      triggeredInitialPopup.current = true;
      void showTeachableMomentAlert(
        activeTemplate.title,
        activeTemplate.redFlags.map((rf) => `${rf.label}: ${rf.detail}`)
      );
    } else if (
      modeParam === "reported" &&
      !triggeredInitialPopup.current
    ) {
      triggeredInitialPopup.current = true;
      void showSuccessAlert(
        "ขอบคุณที่รายงานอีเมลต้องสงสัย!",
        "คุณสังเกตเห็นความผิดปกติและกดแจ้งรายงานได้ถูกต้อง ระบบได้บันทึกสถานะ <strong>รายงานต้องสงสัย (Reported)</strong> เข้าสู่แดชบอร์ดเรียบร้อยแล้ว"
      );
    }
  }, [modeParam, activeTemplate]);

  useEffect(() => {
    if (
      !isHydrated ||
      (modeParam !== "clicked" && modeParam !== "reported") ||
      !campaignParam ||
      (!empParam && !emailParam) ||
      recordedClickRef.current
    ) {
      return;
    }
    recordedClickRef.current = true;

    const validDept: Department = deptParam?.trim() || "Operations";
    const trackedStatus = modeParam === "reported" ? "reported" : "clicked";

    void Promise.resolve().then(() => {
      const resolvedId = upsertTelemetryInteraction({
        campaignId: campaignParam,
        recordId: empParam || undefined,
        email: emailParam || undefined,
        name: nameParam || undefined,
        employeeCode: codeParam || undefined,
        department: validDept,
        status: trackedStatus,
      });

      const settings = loadEmailSettings();
      void sendTrackingBeacon(
        {
          campaignId: campaignParam,
          recordId: resolvedId,
          email: emailParam || "",
          name: nameParam || undefined,
          employeeCode: codeParam || undefined,
          department: validDept,
          status: trackedStatus,
        },
        settings.appsScriptUrl
      );
    });
  }, [
    isHydrated,
    modeParam,
    campaignParam,
    empParam,
    emailParam,
    nameParam,
    codeParam,
    deptParam,
    upsertTelemetryInteraction,
  ]);

  const handleSimulatedFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Explicitly do NOT read or store any form field values; only record simulation event
    if (activeEmployee) {
      updateTelemetryStatus(activeEmployee.id, "form_interacted");
      const settings = loadEmailSettings();
      void sendTrackingBeacon(
        {
          campaignId: activeEmployee.campaignId,
          recordId: activeEmployee.id,
          email: activeEmployee.email,
          name: activeEmployee.name,
          employeeCode: activeEmployee.employeeCode,
          department: activeEmployee.department,
          status: "form_interacted",
        },
        settings.appsScriptUrl
      );
    } else if (campaignParam && (empParam || emailParam)) {
      const validDept: Department = deptParam?.trim() || "Operations";
      const settings = loadEmailSettings();
      void sendTrackingBeacon(
        {
          campaignId: campaignParam,
          recordId: empParam || "",
          email: emailParam || "",
          name: nameParam || undefined,
          employeeCode: codeParam || undefined,
          department: validDept,
          status: "form_interacted",
        },
        settings.appsScriptUrl
      );
    }
    setShowFormSimulation(false);
    if (activeTemplate) {
      await showTeachableMomentAlert(
        activeTemplate.title,
        activeTemplate.redFlags.map((rf) => `${rf.label}: ${rf.detail}`)
      );
    }
  };

  const handleReportPhishing = async () => {
    const settings = loadEmailSettings();
    if (activeEmployee) {
      updateTelemetryStatus(activeEmployee.id, "reported");
      void sendTrackingBeacon(
        {
          campaignId: activeEmployee.campaignId,
          recordId: activeEmployee.id,
          email: activeEmployee.email,
          name: activeEmployee.name,
          employeeCode: activeEmployee.employeeCode,
          department: activeEmployee.department,
          status: "reported",
        },
        settings.appsScriptUrl
      );
      await showSuccessAlert(
        "รายงานอีเมลต้องสงสัยสำเร็จ",
        `บันทึกสถานะการแจ้งรายงานของ <strong>${activeEmployee.name}</strong> เข้าสู่แดชบอร์ดเรียบร้อยแล้ว`
      );
      return;
    }

    if (campaignParam && (empParam || emailParam)) {
      const validDept: Department = deptParam?.trim() || "Operations";
      const resolvedId = upsertTelemetryInteraction({
        campaignId: campaignParam,
        recordId: empParam || undefined,
        email: emailParam || undefined,
        name: nameParam || undefined,
        employeeCode: codeParam || undefined,
        department: validDept,
        status: "reported",
      });
      void sendTrackingBeacon(
        {
          campaignId: campaignParam,
          recordId: resolvedId,
          email: emailParam || "",
          name: nameParam || undefined,
          employeeCode: codeParam || undefined,
          department: validDept,
          status: "reported",
        },
        settings.appsScriptUrl
      );
      await showSuccessAlert(
        "รายงานอีเมลต้องสงสัยสำเร็จ",
        "บันทึกสถานะการแจ้งรายงาน (Reported) เข้าสู่แดชบอร์ดเรียบร้อยแล้ว"
      );
      return;
    }

    await showWarningAlert(
      "ยังไม่มีรายการพนักงานหรือแคมเปญที่เชื่อมโยง",
      "กรุณาเปิดลิงก์จากอีเมลทดสอบ หรือเลือกรายชื่อพนักงานด้านล่างก่อนกดรายงาน"
    );
  };

  const handleSubmitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Object.keys(answers).length < AWARENESS_QUIZ.length) {
      await showWarningAlert(
        "กรุณาตอบคำถามให้ครบทุกข้อ",
        "แบบทดสอบสั้นมีทั้งหมด 3 ข้อ กรุณาเลือกคำตอบให้ครบก่อนส่งผลประเมิน"
      );
      return;
    }

    let correctCount = 0;
    for (const q of AWARENESS_QUIZ) {
      if (answers[q.id] === q.correctIndex) {
        correctCount += 1;
      }
    }

    const score = Math.round((correctCount / AWARENESS_QUIZ.length) * 100);
    const passed = score >= 67;
    setQuizResult({ score, passed });

    if (passed) {
      if (activeEmployee) {
        completeTraining(activeEmployee.id, score);
        const settings = loadEmailSettings();
        void sendTrackingBeacon(
          {
            campaignId: activeEmployee.campaignId,
            recordId: activeEmployee.id,
            email: activeEmployee.email,
            name: activeEmployee.name,
            employeeCode: activeEmployee.employeeCode,
            department: activeEmployee.department,
            status:
              activeEmployee.status === "not_opened" ||
              activeEmployee.status === "unopened_expired" ||
              activeEmployee.status === "opened"
                ? "clicked"
                : activeEmployee.status,
            quizScore: score,
            trainingCompleted: true,
          },
          settings.appsScriptUrl
        );
        await showSuccessAlert(
          `ผ่านการอบรม Security Awareness (${score}%)`,
          `บันทึกผลการอบรมของ <strong>${activeEmployee.name}</strong> เรียบร้อยแล้ว และสามารถใช้เป็นหลักฐานตามมาตรฐาน ISO 27001 A.6.3 ได้`
        );
      } else {
        await showSuccessAlert(
          `ผ่านแบบทดสอบ Security Awareness (${score}%)`,
          "ทำแบบทดสอบผ่านเกณฑ์เรียบร้อยแล้ว (ยังไม่มีรายการพนักงานในแคมเปญที่กำลังทดสอบ)"
        );
      }
    } else {
      await showWarningAlert(
        `คะแนนที่ได้ ${score}% ยังไม่ผ่านเกณฑ์ (ต้องได้อย่างน้อย 67%)`,
        "กรุณาทบทวนคำอธิบายในแต่ละข้อแล้วลองทำแบบทดสอบอีกครั้ง"
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Instant Teachable Moment Alert Banner */}
      <section className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-white to-rose-50 p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 text-xl">
              <i className="fa-solid fa-user-shield"></i>
            </div>
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                <i className="fa-solid fa-triangle-exclamation"></i>
                Instant Teachable Moment
              </span>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1.5">
                นี่คือการจำลองเหตุการณ์ Phishing Simulation ขององค์กร
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                หากคุณคลิกลิงก์จากอีเมลทดสอบ ระบบจะแสดงหน้าแจ้งเตือนนี้ทันทีเพื่อให้เรียนรู้จุดสังเกตและทำคอร์สสั้น Security Awareness ภายใน 3 นาที
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (activeTemplate) {
                  void showTeachableMomentAlert(
                    activeTemplate.title,
                    activeTemplate.redFlags.map(
                      (rf) => `${rf.label}: ${rf.detail}`
                    )
                  );
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <i className="fa-solid fa-bell"></i>
              <span>แสดง Popup แจ้งเตือนทันที</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFormSimulation((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <i className="fa-solid fa-shield-halved text-sky-600"></i>
              <span>
                {showFormSimulation
                  ? "ปิดตัวอย่างหน้าดักจับจำลอง"
                  : "จำลองขั้นกรอกข้อมูล (ไม่เก็บข้อมูลจริง)"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleReportPhishing()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <i className="fa-solid fa-flag"></i>
              <span>รายงานอีเมลต้องสงสัย</span>
            </button>
          </div>
        </div>
      </section>

      {/* Scenario & Employee Learner Selector */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            สถานการณ์อีเมลที่ใช้ทบทวนจุดสังเกต
          </label>
          <select
            value={selectedTemplateId}
            onChange={(e) => setManualTemplateId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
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
            บันทึกผลการอบรมสำหรับพนักงาน
          </label>
          <select
            value={selectedEmployeeId}
            onChange={(e) => setManualEmployeeId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            disabled={telemetry.length === 0}
          >
            {telemetry.length === 0 ? (
              <option value="">ยังไม่มีรายการพนักงานในแคมเปญทดสอบ</option>
            ) : (
              telemetry.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} - {emp.name} ({getDepartmentLabel(emp.department)})
                </option>
              ))
            )}
          </select>
        </div>
      </section>

      {/* Optional Non-Recording Awareness Form Demo */}
      {showFormSimulation && (
        <section className="rounded-2xl border-2 border-dashed border-rose-300 bg-rose-50/40 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-rose-900 flex items-center gap-2">
              <i className="fa-solid fa-lock text-rose-600"></i>
              <span>
                ตัวอย่างหน้าจอยืนยันตัวตนจำลอง (ระบบไม่บันทึกหรือส่งข้อมูลที่พิมพ์)
              </span>
            </h2>
            <span className="text-xs font-semibold text-rose-700 bg-rose-100 px-2.5 py-1 rounded-full">
              Zero Credential Storage
            </span>
          </div>
          <p className="text-xs text-slate-600">
            คำเตือน: หน้านี้ใช้จำลองเหตุการณ์เพื่อทดสอบความระมัดระวังเท่านั้น ห้ามกรอกรหัสผ่านจริงขององค์กร เมื่อกดส่ง ระบบจะไม่เก็บค่าใดๆ และจะแสดงคำแนะนำทันที
          </p>
          <form
            onSubmit={handleSimulatedFormSubmit}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ชื่อผู้ใช้จำลอง (ใส่ข้อความทดสอบ)
              </label>
              <input
                type="text"
                autoComplete="off"
                placeholder="demo-user (ไม่ถูกบันทึก)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                รหัสผ่านจำลอง (ห้ามใช้รหัสจริง)
              </label>
              <input
                type="password"
                autoComplete="new-password"
                placeholder="********"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              <i className="fa-solid fa-paper-plane mr-1.5"></i>
              ทดสอบการส่ง (ดูแจ้งเตือน)
            </button>
          </form>
        </section>
      )}

      {/* Red Flags Breakdown for Selected Template */}
      {activeTemplate && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-magnifying-glass text-amber-600"></i>
              <span>วิเคราะห์จุดสังเกตจากอีเมล: {activeTemplate.title}</span>
            </h2>
            <span className="text-xs font-mono text-slate-500">
              ผู้ส่งจำลอง: {activeTemplate.senderEmail}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {activeTemplate.redFlags.map((flag) => (
              <div
                key={flag.id}
                className="rounded-xl border border-amber-200 bg-amber-50/50 p-4"
              >
                <p className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <i className="fa-solid fa-flag text-rose-500"></i>
                  <span>{flag.label}</span>
                </p>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  {flag.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Micro-Training Modules */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <i className="fa-solid fa-graduation-cap text-sky-600"></i>
          <span>คอร์สสั้น Security Awareness: 4 ขั้นตอนป้องกัน Phishing</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {AWARENESS_MODULES.map((mod) => (
            <div
              key={mod.id}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2"
            >
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                <i className={mod.icon}></i>
              </div>
              <h3 className="font-bold text-sm text-slate-900">{mod.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {mod.summary}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Assessment Quiz */}
      <form
        onSubmit={handleSubmitQuiz}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-clipboard-check text-emerald-600"></i>
              <span>แบบทดสอบวัดความเข้าใจหลังการแจ้งเตือน (3 ข้อ)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              เกณฑ์ผ่าน 67% ขึ้นไป เพื่อบันทึกหลักฐานการฝึกอบรมประจำรอบ
            </p>
          </div>
          {quizResult && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                quizResult.passed
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-rose-100 text-rose-700"
              }`}
            >
              <i
                className={`fa-solid ${
                  quizResult.passed ? "fa-award" : "fa-rotate-right"
                }`}
              ></i>
              คะแนนล่าสุด: {quizResult.score}% (
              {quizResult.passed ? "ผ่านเกณฑ์" : "ไม่ผ่านเกณฑ์"})
            </span>
          )}
        </div>

        <div className="space-y-5">
          {AWARENESS_QUIZ.map((q, qIdx) => {
            const selected = answers[q.id];
            return (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 p-4 space-y-3"
              >
                <p className="text-sm font-semibold text-slate-900">
                  ข้อที่ {qIdx + 1}: {q.question}
                </p>
                <div className="space-y-2">
                  {q.options.map((opt, oIdx) => (
                    <label
                      key={oIdx}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm cursor-pointer transition-colors ${
                        selected === oIdx
                          ? "border-sky-500 bg-sky-50/70 text-slate-900 font-medium"
                          : "border-slate-200 hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        checked={selected === oIdx}
                        onChange={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: oIdx }))
                        }
                        className="mt-1 accent-sky-600"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
                {quizResult && (
                  <p className="text-xs rounded-lg bg-slate-100 p-2.5 text-slate-700">
                    <i className="fa-solid fa-lightbulb text-amber-500 mr-1.5"></i>
                    <strong>เฉลย:</strong> {q.explanation}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 shadow-xs cursor-pointer"
          >
            <i className="fa-solid fa-check-double"></i>
            <span>ส่งคำตอบและบันทึกผลการอบรม</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export default function TrainingPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
          <i className="fa-solid fa-spinner fa-spin mr-2"></i>
          กำลังโหลดเนื้อหาการฝึกอบรม Security Awareness...
        </div>
      }
    >
      <TrainingContent />
    </Suspense>
  );
}
