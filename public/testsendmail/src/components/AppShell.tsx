"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useSimulation } from "@/context/SimulationContext";
import { showConfirmAlert, showToast } from "@/lib/alerts";
import { PermissionKey, ROLE_LABELS } from "@/types/simulation";

interface NavItem {
  href: string;
  label: string;
  icon: string;
  subtitle: string;
  requiredPermission?: PermissionKey;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "ภาพรวมและรายงานผล",
    icon: "fa-solid fa-chart-pie",
    subtitle: "วิเคราะห์แยกแผนกและรายบุคคล",
  },
  {
    href: "/import/",
    label: "นำเข้าอีเมลเป้าหมาย",
    icon: "fa-solid fa-file-import",
    subtitle: "Import Mail CSV / รายชื่อทดสอบ",
  },
  {
    href: "/templates/",
    label: "เทมเพลตและจำลองอีเมล",
    icon: "fa-solid fa-envelope-open-text",
    subtitle: "คลังอีเมลหลอกลวงภาษาไทย",
  },
  {
    href: "/campaigns/",
    label: "จัดการแคมเปญทดสอบ",
    icon: "fa-solid fa-paper-plane",
    subtitle: "จำลองการส่งและติดตามผล",
  },
  {
    href: "/training/",
    label: "ฝึกอบรมและแจ้งเตือนทันที",
    icon: "fa-solid fa-graduation-cap",
    subtitle: "Teachable Moment & Quiz",
  },
  {
    href: "/compliance/",
    label: "มาตรฐานและหลักฐานตรวจสอบ",
    icon: "fa-solid fa-shield-halved",
    subtitle: "ISO 27001 / NIST CSF",
  },
  {
    href: "/users/",
    label: "ผู้ใช้งานและจัดการสิทธิ์",
    icon: "fa-solid fa-users-gear",
    subtitle: "เพิ่มผู้ใช้และกำหนด RBAC",
    requiredPermission: "manage_users",
  },
  {
    href: "/guide/",
    label: "คู่มือการใช้งานระบบ",
    icon: "fa-solid fa-book-open",
    subtitle: "ขั้นตอนใช้งานและแนวทางปฏิบัติ",
  },
];

function isRouteActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/" || pathname === "";
  }
  return pathname.startsWith(href.replace(/\/$/, ""));
}

function isPublicRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/login") || pathname.startsWith("/training")
  );
}

export default function AppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, isAuthHydrated, logout, hasPermission } = useAuth();
  const { resetDemoData } = useSimulation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const onLoginRoute = pathname.startsWith("/login");
  const publicRoute = isPublicRoute(pathname);

  useEffect(() => {
    if (isAuthHydrated && !currentUser && !publicRoute) {
      router.replace("/login/");
    }
  }, [isAuthHydrated, currentUser, publicRoute, router]);

  if (onLoginRoute) {
    return <>{children}</>;
  }

  if (!isAuthHydrated || (!currentUser && !publicRoute)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600">
        <div className="text-center space-y-2">
          <i className="fa-solid fa-spinner fa-spin text-2xl text-sky-600"></i>
          <p className="text-sm font-medium">กำลังตรวจสอบสิทธิ์เข้าใช้งานระบบ...</p>
        </div>
      </div>
    );
  }

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.requiredPermission || hasPermission(item.requiredPermission)
  );

  const handleReset = async () => {
    const result = await showConfirmAlert(
      "รีเซ็ตข้อมูลจำลองเริ่มต้น?",
      "ข้อมูลแคมเปญ รายชื่อนำเข้า เทมเพลตที่สร้างเอง และผลทดสอบทั้งหมดจะกลับไปเป็นค่าตั้งต้นของระบบสาธิต",
      "รีเซ็ตข้อมูล",
      "ยกเลิก"
    );
    if (result.isConfirmed) {
      resetDemoData();
      showToast("รีเซ็ตข้อมูลทดสอบเรียบร้อยแล้ว", "success");
    }
  };

  const handleLogout = async () => {
    const result = await showConfirmAlert(
      "ออกจากระบบ?",
      "ต้องการออกจากระบบผู้ดูแล PhishGuard TH ใช่หรือไม่",
      "ออกจากระบบ",
      "ยกเลิก"
    );
    if (result.isConfirmed) {
      logout();
      router.replace("/login/");
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800">
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 border border-sky-400/30">
            <i className="fa-solid fa-shield-halved text-lg"></i>
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-white">
              PhishGuard TH
            </p>
            <p className="text-xs text-slate-400">
              Phishing Simulation Platform
            </p>
          </div>
        </div>

        <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const active = isRouteActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group flex items-start gap-3 rounded-xl px-3.5 py-2.5 transition-all ${
                  active
                    ? "bg-sky-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                }`}
              >
                <i
                  className={`${item.icon} mt-0.5 text-sm w-5 text-center ${
                    active
                      ? "text-white"
                      : "text-slate-400 group-hover:text-sky-400"
                  }`}
                ></i>
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-tight">
                    {item.label}
                  </p>
                  <p
                    className={`text-[11px] mt-0.5 truncate ${
                      active ? "text-sky-100" : "text-slate-400"
                    }`}
                  >
                    {item.subtitle}
                  </p>
                </div>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2.5">
          {currentUser ? (
            <div className="rounded-xl bg-slate-800/90 p-3 border border-slate-700/70">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-sky-500/20 text-sky-400 text-xs font-bold shrink-0">
                  <i className="fa-solid fa-user-check"></i>
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {currentUser.fullName}
                  </p>
                  <p className="text-[11px] text-sky-300 truncate">
                    {ROLE_LABELS[currentUser.role]}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleReset()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-2 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
                >
                  <i className="fa-solid fa-rotate-left"></i>
                  <span>รีเซ็ตข้อมูล</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-rose-600/20 border border-rose-500/30 px-2 py-1.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-600 hover:text-white cursor-pointer"
                >
                  <i className="fa-solid fa-right-from-bracket"></i>
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            </div>
          ) : (
            <Link
              href="/login/"
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <i className="fa-solid fa-right-to-bracket"></i>
              <span>เข้าสู่ระบบผู้ดูแล</span>
            </Link>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-72 max-w-[85vw] flex-col bg-slate-900 text-slate-100 p-4 z-10">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <i className="fa-solid fa-shield-halved text-sky-400 text-lg"></i>
                <span className="font-bold text-white">PhishGuard TH</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-white"
                aria-label="ปิดเมนู"
              >
                <i className="fa-solid fa-xmark text-lg"></i>
              </button>
            </div>
            <nav className="mt-4 space-y-1 flex-1 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const active = isRouteActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      active
                        ? "bg-sky-600 text-white"
                        : "text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <i className={`${item.icon} w-5 text-center`}></i>
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            {currentUser ? (
              <div className="pt-3 border-t border-slate-800 space-y-2">
                <p className="text-xs text-slate-300 truncate">
                  <i className="fa-solid fa-user mr-1.5 text-sky-400"></i>
                  {currentUser.fullName}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void handleLogout();
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-rose-600/20 border border-rose-500/30 px-3 py-2 text-xs text-rose-300"
                >
                  <i className="fa-solid fa-right-from-bracket"></i>
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login/"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-4 flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white"
              >
                <i className="fa-solid fa-right-to-bracket"></i>
                <span>เข้าสู่ระบบ</span>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
              aria-label="เปิดเมนู"
            >
              <i className="fa-solid fa-bars"></i>
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-slate-500">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1">
                <i className="fa-solid fa-circle-check text-[11px]"></i>
                Safe Simulation Sandbox
              </span>
              {currentUser && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 text-slate-700 px-2.5 py-1">
                  <i className="fa-solid fa-user-shield text-sky-600 text-[11px]"></i>
                  {currentUser.username} ({ROLE_LABELS[currentUser.role]})
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/guide/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <i className="fa-solid fa-book-open text-sky-600"></i>
              <span className="hidden sm:inline">คู่มือใช้งาน</span>
            </Link>
            <Link
              href="/import/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <i className="fa-solid fa-file-import text-emerald-600"></i>
              <span className="hidden sm:inline">Import Mail</span>
            </Link>
            <Link
              href="/training/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors"
            >
              <i className="fa-solid fa-graduation-cap text-amber-400"></i>
              <span>Security Awareness</span>
            </Link>
          </div>
        </header>

        <main className="print-full flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          {children}
        </main>

        <footer className="no-print border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-3 text-center text-xs text-slate-500">
          พัฒนาโดย แผนกเทคโนโลยีสารสนเทศ บริษัทเชียงใหม่โฟรเซ่นฟูดส์ จำกัด(มหาชน)
        </footer>
      </div>
    </div>
  );
}
