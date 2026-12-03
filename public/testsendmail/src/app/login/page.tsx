"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { showSuccessAlert, showWarningAlert } from "@/lib/alerts";

export default function LoginPage() {
  const router = useRouter();
  const { currentUser, isAuthHydrated, login } = useAuth();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (isAuthHydrated && currentUser) {
      router.replace("/");
    }
  }, [isAuthHydrated, currentUser, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      await showWarningAlert(
        "กรุณากรอกข้อมูลเข้าสู่ระบบ",
        "โปรดระบุชื่อผู้ใช้งานและรหัสผ่านให้ครบถ้วน"
      );
      return;
    }

    const res = login(username, password);
    if (!res.ok) {
      await showWarningAlert(
        "ไม่สามารถเข้าสู่ระบบได้",
        res.reason ?? "ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง"
      );
      return;
    }

    await showSuccessAlert(
      "เข้าสู่ระบบสำเร็จ",
      "ยินดีต้อนรับเข้าสู่ระบบ PhishGuard TH"
    );
    router.replace("/");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-400 border border-sky-400/30 text-2xl">
            <i className="fa-solid fa-shield-halved"></i>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            PhishGuard TH
          </h1>
          <p className="text-sm text-slate-400">
            ระบบทดสอบ Phishing Simulation และ Security Awareness สำหรับองค์กร
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-800 bg-white p-7 shadow-xl space-y-5"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <i className="fa-solid fa-user-lock text-sky-600"></i>
              <span>เข้าสู่ระบบผู้ดูแลและทีมงาน</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              กรุณาลงชื่อเข้าใช้เพื่อจัดการแคมเปญ นำเข้าอีเมล และดูรายงานผล
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                ชื่อผู้ใช้งาน (Username)
              </label>
              <div className="relative">
                <i className="fa-solid fa-user text-slate-400 text-sm absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="กรอกชื่อผู้ใช้งาน"
                  autoComplete="username"
                  className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                รหัสผ่าน (Password)
              </label>
              <div className="relative">
                <i className="fa-solid fa-key text-slate-400 text-sm absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="กรอกรหัสผ่าน"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-slate-300 pl-10 pr-10 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="แสดงหรือซ่อนรหัสผ่าน"
                >
                  <i
                    className={`fa-solid ${
                      showPassword ? "fa-eye-slash" : "fa-eye"
                    }`}
                  ></i>
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-right-to-bracket"></i>
            <span>เข้าสู่ระบบ</span>
          </button>

          <div className="pt-2 border-t border-slate-100 text-center space-y-1">
            <p className="text-xs font-medium text-slate-600">
              พัฒนาโดย แผนกเทคโนโลยีสารสนเทศ บริษัทเชียงใหม่โฟรเซ่นฟูดส์ จำกัด(มหาชน)
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
