"use client";

import React, { useState } from "react";
import Swal from "sweetalert2";
import { useAuth } from "@/context/AuthContext";
import {
  showConfirmAlert,
  showSuccessAlert,
  showToast,
  showWarningAlert,
} from "@/lib/alerts";
import {
  ALL_DEPARTMENTS,
  DEPARTMENT_LABELS,
  Department,
  PERMISSION_LABELS,
  PermissionKey,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  UserRole,
} from "@/types/simulation";

const ALL_ROLES: UserRole[] = [
  "admin",
  "security_analyst",
  "trainer",
  "auditor",
];

const ALL_PERMISSIONS: PermissionKey[] = [
  "manage_users",
  "import_recipients",
  "manage_campaigns",
  "manage_templates",
  "assign_training",
  "export_compliance",
];

export default function UsersPage() {
  const {
    users,
    currentUser,
    hasPermission,
    addUser,
    updateUserRole,
    toggleUserActive,
    resetUserPassword,
    deleteUser,
  } = useAuth();

  const canManageUsers = hasPermission("manage_users");

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState<Department>("IT");
  const [role, setRole] = useState<UserRole>("security_analyst");
  const [password, setPassword] = useState("");

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) {
      await showWarningAlert(
        "ไม่มีสิทธิ์ดำเนินการ",
        "เฉพาะผู้ดูแลระบบสูงสุด (Admin) เท่านั้นที่สามารถเพิ่มผู้ใช้งานได้"
      );
      return;
    }

    if (
      !fullName.trim() ||
      !username.trim() ||
      !email.trim() ||
      !password.trim()
    ) {
      await showWarningAlert(
        "ข้อมูลไม่ครบถ้วน",
        "กรุณากรอกชื่อ-นามสกุล Username อีเมล และรหัสผ่านเริ่มต้นให้ครบ"
      );
      return;
    }

    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (!emailValid) {
      await showWarningAlert(
        "รูปแบบอีเมลไม่ถูกต้อง",
        "กรุณากรอกอีเมลให้ถูกต้อง เช่น user@company.local"
      );
      return;
    }

    const result = addUser({
      fullName,
      username,
      email,
      department,
      role,
      password,
    });

    if (!result.ok) {
      await showWarningAlert(
        "ไม่สามารถเพิ่มผู้ใช้งานได้",
        result.reason ?? "เกิดข้อผิดพลาด"
      );
      return;
    }

    setFullName("");
    setUsername("");
    setEmail("");
    setPassword("");

    await showSuccessAlert(
      "เพิ่มผู้ใช้งานสำเร็จ",
      `สร้างบัญชี <strong>${result.user?.username}</strong> (${ROLE_LABELS[role]}) เรียบร้อยแล้ว`
    );
  };

  const handleResetPassword = async (userId: string, uname: string) => {
    const res = await Swal.fire({
      title: `ตั้งรหัสผ่านใหม่สำหรับ ${uname}`,
      input: "password",
      inputLabel: "ระบุรหัสผ่านใหม่ (อย่างน้อย 4 ตัวอักษร)",
      inputPlaceholder: "รหัสผ่านใหม่",
      showCancelButton: true,
      confirmButtonText: "บันทึกรหัสผ่าน",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#0284c7",
      iconHtml:
        '<span class="inline-flex h-16 w-16 items-center justify-center rounded-full bg-sky-100 text-sky-600 text-2xl"><i class="fa-solid fa-key"></i></span>',
      customClass: {
        popup: "pg-swal-popup",
        title: "pg-swal-title",
        icon: "pg-swal-icon",
      },
      inputValidator: (value) => {
        if (!value || value.length < 4) {
          return "กรุณาระบุรหัสผ่านอย่างน้อย 4 ตัวอักษร";
        }
        return null;
      },
    });

    if (res.isConfirmed && typeof res.value === "string") {
      resetUserPassword(userId, res.value);
      showToast(`เปลี่ยนรหัสผ่านของ ${uname} เรียบร้อยแล้ว`, "success");
    }
  };

  const handleDeleteUser = async (userId: string, uname: string) => {
    if (currentUser?.id === userId) {
      await showWarningAlert(
        "ไม่สามารถลบบัญชีที่กำลังใช้งานอยู่",
        "คุณกำลังเข้าสู่ระบบด้วยบัญชีนี้ จึงไม่สามารถลบตัวเองได้"
      );
      return;
    }

    const res = await showConfirmAlert(
      "ยืนยันการลบผู้ใช้งาน?",
      `ต้องการลบบัญชี <strong>${uname}</strong> ออกจากระบบใช่หรือไม่`,
      "ลบบัญชี",
      "ยกเลิก"
    );
    if (res.isConfirmed) {
      deleteUser(userId);
      showToast(`ลบบัญชี ${uname} ออกจากระบบแล้ว`, "success");
    }
  };

  if (!canManageUsers) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center space-y-3">
        <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 text-2xl">
          <i className="fa-solid fa-lock"></i>
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          จำกัดสิทธิ์เฉพาะผู้ดูแลระบบ (Admin)
        </h1>
        <p className="text-sm text-slate-600 max-w-lg mx-auto">
          บัญชีปัจจุบันของคุณ ({currentUser ? ROLE_LABELS[currentUser.role] : "-"}) ไม่มีสิทธิ์จัดการผู้ใช้งานและกำหนดสิทธิ์ RBAC
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          จัดการผู้ใช้งานและกำหนดสิทธิ์ (RBAC)
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          เพิ่มผู้ใช้งาน กำหนดบทบาทหน้าที่ ระงับหรือเปิดใช้งานบัญชี และตรวจสอบขอบเขตสิทธิ์ของแต่ละตำแหน่ง
        </p>
      </div>

      {/* Add New User Form */}
      <form
        onSubmit={handleCreateUser}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
      >
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
          <i className="fa-solid fa-user-plus text-sky-600"></i>
          <span>เพิ่มผู้ใช้งานระบบใหม่</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ชื่อ-นามสกุล *
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="เช่น สมชาย ใจดี"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              ชื่อผู้ใช้งาน (Username) *
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="somchai.j"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              อีเมลองค์กร *
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="somchai.j@company.local"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              แผนก
            </label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value as Department)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {ALL_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {DEPARTMENT_LABELS[d]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              สิทธิ์การใช้งาน (Role) *
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              รหัสผ่านเริ่มต้น *
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="ตั้งรหัสผ่านเริ่มต้น"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700 cursor-pointer"
          >
            <i className="fa-solid fa-user-check"></i>
            <span>บันทึกผู้ใช้งานใหม่</span>
          </button>
        </div>
      </form>

      {/* Users Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <i className="fa-solid fa-users-gear text-sky-600"></i>
            <span>รายชื่อผู้ใช้งานทั้งหมด ({users.length} บัญชี)</span>
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">ผู้ใช้งาน</th>
                <th className="px-5 py-3 text-left font-semibold">แผนก</th>
                <th className="px-5 py-3 text-left font-semibold">บทบาท / สิทธิ์</th>
                <th className="px-5 py-3 text-left font-semibold">สถานะ</th>
                <th className="px-5 py-3 text-left font-semibold">เข้าใช้ล่าสุด</th>
                <th className="px-5 py-3 text-right font-semibold">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = currentUser?.id === u.id;
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {u.fullName}{" "}
                        {isSelf && (
                          <span className="ml-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                            บัญชีของคุณ
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 font-mono">
                        @{u.username} · {u.email}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">
                      {DEPARTMENT_LABELS[u.department]}
                    </td>
                    <td className="px-5 py-3.5">
                      <select
                        value={u.role}
                        disabled={isSelf}
                        onChange={(e) => {
                          updateUserRole(u.id, e.target.value as UserRole);
                          showToast(
                            `อัปเดตสิทธิ์ของ ${u.username} แล้ว`,
                            "success"
                          );
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 disabled:opacity-60"
                        aria-label={`สิทธิ์ของ ${u.username}`}
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          u.active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        <i
                          className={`fa-solid ${
                            u.active ? "fa-circle-check" : "fa-ban"
                          }`}
                        ></i>
                        {u.active ? "ใช้งานปกติ" : "ระงับชั่วคราว"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {u.lastLoginAt ?? "ยังไม่เคยเข้าสู่ระบบ"}
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleResetPassword(u.id, u.username)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <i className="fa-solid fa-key text-amber-600"></i>
                        <span>รีเซ็ตรหัส</span>
                      </button>
                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              toggleUserActive(u.id);
                              showToast(
                                `${u.active ? "ระงับ" : "เปิดใช้งาน"}บัญชี ${u.username} แล้ว`,
                                "info"
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <i
                              className={`fa-solid ${
                                u.active
                                  ? "fa-user-slash text-rose-600"
                                  : "fa-user-check text-emerald-600"
                              }`}
                            ></i>
                            <span>{u.active ? "ระงับ" : "เปิดใช้"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleDeleteUser(u.id, u.username)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <i className="fa-solid fa-trash-can"></i>
                            <span>ลบ</span>
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Permission Matrix */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-200">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <i className="fa-solid fa-table-cells text-sky-600"></i>
            <span>ตารางสรุปขอบเขตสิทธิ์ตามบทบาท (RBAC Permission Matrix)</span>
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs sm:text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">สิทธิ์การทำงาน</th>
                {ALL_ROLES.map((r) => (
                  <th key={r} className="px-4 py-3 text-center font-semibold">
                    {ROLE_LABELS[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ALL_PERMISSIONS.map((perm) => (
                <tr key={perm}>
                  <td className="px-5 py-3 font-medium text-slate-800">
                    {PERMISSION_LABELS[perm]}
                  </td>
                  {ALL_ROLES.map((r) => {
                    const allowed = ROLE_PERMISSIONS[r].includes(perm);
                    return (
                      <td key={r} className="px-4 py-3 text-center">
                        {allowed ? (
                          <i className="fa-solid fa-circle-check text-emerald-600 text-base"></i>
                        ) : (
                          <i className="fa-solid fa-minus text-slate-300"></i>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
