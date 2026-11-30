"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Sentinel used by the company scope select for "whole group". */
export const SCOPE_ALL = "__all__";

type ShellState = {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (v: boolean) => void;
  /** Superadmin's selected company scope ("__all__" or a company id). */
  selectedCompanyId: string;
  setSelectedCompanyId: (v: string) => void;
};

export const useShellStore = create<ShellState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setSidebarCollapsed: (v: boolean) => set({ sidebarCollapsed: v }),
      selectedCompanyId: SCOPE_ALL,
      setSelectedCompanyId: (v: string) => set({ selectedCompanyId: v }),
    }),
    { name: "hrms-shell" }
  )
);
