"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { SEED_USERS } from "@/data/seedData";
import {
  Department,
  PermissionKey,
  ROLE_PERMISSIONS,
  SystemUser,
  UserRole,
} from "@/types/simulation";

interface AuthContextValue {
  users: SystemUser[];
  currentUser: SystemUser | null;
  isAuthHydrated: boolean;
  login: (
    username: string,
    password: string
  ) => { ok: boolean; reason?: string };
  logout: () => void;
  hasPermission: (permission: PermissionKey) => boolean;
  addUser: (input: {
    username: string;
    password: string;
    fullName: string;
    email: string;
    department: Department;
    role: UserRole;
  }) => { ok: boolean; reason?: string; user?: SystemUser };
  updateUserRole: (userId: string, role: UserRole) => void;
  toggleUserActive: (userId: string) => void;
  resetUserPassword: (userId: string, newPassword: string) => void;
  deleteUser: (userId: string) => void;
  resetUsersToDefault: () => void;
}

const USERS_STORAGE_KEY = "phishguard_users_v1";
const SESSION_STORAGE_KEY = "phishguard_session_user_id_v1";

function nowFormatted(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [users, setUsers] = useState<SystemUser[]>(SEED_USERS);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isAuthHydrated, setIsAuthHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const savedUsers = window.localStorage.getItem(USERS_STORAGE_KEY);
        const parsedUsers = savedUsers
          ? (JSON.parse(savedUsers) as SystemUser[])
          : SEED_USERS;
        if (Array.isArray(parsedUsers) && parsedUsers.length > 0) {
          setUsers(parsedUsers);
        }

        const savedSessionId =
          window.localStorage.getItem(SESSION_STORAGE_KEY);
        if (savedSessionId) {
          setCurrentUserId(savedSessionId);
        }
      } catch {
        // Ignore storage parse failures
      } finally {
        if (!cancelled) {
          setIsAuthHydrated(true);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isAuthHydrated) return;
    try {
      window.localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    } catch {
      // Ignore quota errors
    }
  }, [users, isAuthHydrated]);

  useEffect(() => {
    if (!isAuthHydrated) return;
    try {
      if (currentUserId) {
        window.localStorage.setItem(SESSION_STORAGE_KEY, currentUserId);
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  }, [currentUserId, isAuthHydrated]);

  const currentUser =
    users.find((u) => u.id === currentUserId && u.active) ?? null;

  const login = (
    username: string,
    password: string
  ): { ok: boolean; reason?: string } => {
    const cleanUser = username.trim().toLowerCase();
    const matched = users.find(
      (u) => u.username.toLowerCase() === cleanUser
    );
    if (!matched || matched.password !== password) {
      return {
        ok: false,
        reason: "ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง",
      };
    }
    if (!matched.active) {
      return {
        ok: false,
        reason: "บัญชีผู้ใช้นี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ",
      };
    }

    const ts = nowFormatted();
    setUsers((prev) =>
      prev.map((u) =>
        u.id === matched.id ? { ...u, lastLoginAt: ts } : u
      )
    );
    setCurrentUserId(matched.id);
    return { ok: true };
  };

  const logout = () => {
    setCurrentUserId(null);
  };

  const hasPermission = (permission: PermissionKey): boolean => {
    if (!currentUser) return false;
    return ROLE_PERMISSIONS[currentUser.role].includes(permission);
  };

  const addUser = (input: {
    username: string;
    password: string;
    fullName: string;
    email: string;
    department: Department;
    role: UserRole;
  }): { ok: boolean; reason?: string; user?: SystemUser } => {
    const cleanUsername = input.username.trim().toLowerCase();
    if (users.some((u) => u.username.toLowerCase() === cleanUsername)) {
      return { ok: false, reason: "ชื่อผู้ใช้งาน (Username) นี้มีในระบบแล้ว" };
    }
    if (
      users.some(
        (u) => u.email.toLowerCase() === input.email.trim().toLowerCase()
      )
    ) {
      return { ok: false, reason: "อีเมลนี้ถูกใช้งานโดยบัญชีอื่นแล้ว" };
    }

    const created: SystemUser = {
      id: `usr-${Date.now()}`,
      username: input.username.trim(),
      password: input.password,
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      department: input.department,
      role: input.role,
      active: true,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setUsers((prev) => [...prev, created]);
    return { ok: true, user: created };
  };

  const updateUserRole = (userId: string, role: UserRole) => {
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, role } : u))
    );
  };

  const toggleUserActive = (userId: string) => {
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, active: !u.active } : u))
    );
  };

  const resetUserPassword = (userId: string, newPassword: string) => {
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId ? { ...u, password: newPassword } : u
      )
    );
  };

  const deleteUser = (userId: string) => {
    setUsers((prev) => prev.filter((u) => u.id !== userId));
  };

  const resetUsersToDefault = () => {
    setUsers(SEED_USERS);
    try {
      window.localStorage.removeItem(USERS_STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  return (
    <AuthContext.Provider
      value={{
        users,
        currentUser,
        isAuthHydrated,
        login,
        logout,
        hasPermission,
        addUser,
        updateUserRole,
        toggleUserActive,
        resetUserPassword,
        deleteUser,
        resetUsersToDefault,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
