"use client";

import React from "react";

export function DevConsoleSkeleton() {
  return (
    <div
      suppressHydrationWarning
      className="min-h-[100dvh] bg-[#F8FAFC] flex overflow-hidden"
    >
      {/* Desktop Left Sidebar Skeleton */}
      <aside className="hidden lg:flex flex-col w-[248px] bg-[#F9FAFB] border-r border-[#E2E8F0] p-4 justify-between shrink-0">
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <div className="zxz-skeleton h-7 w-28" />
            <div className="zxz-skeleton h-7 w-7 rounded-lg" />
          </div>
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div key={i} className="zxz-skeleton h-9 w-full rounded-xl" />
            ))}
          </div>
        </div>
        <div className="zxz-skeleton h-14 w-full rounded-xl" />
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Topbar Skeleton */}
        <header className="h-14 px-4 sm:px-6 lg:px-8 bg-white border-b border-[#E2E8F0] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="lg:hidden zxz-skeleton w-9 h-9 rounded-lg" />
            <div className="zxz-skeleton h-9 w-48 sm:w-72 rounded-xl" />
          </div>
          <div className="flex items-center gap-2">
            <div className="zxz-skeleton h-9 w-16 rounded-xl" />
            <div className="zxz-skeleton h-9 w-14 rounded-xl" />
            <div className="hidden sm:block zxz-skeleton h-9 w-32 rounded-xl" />
          </div>
        </header>

        {/* Workspace Skeleton */}
        <main className="p-4 sm:p-6 lg:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <div className="zxz-skeleton h-7 w-48" />
            <div className="zxz-skeleton h-10 w-36 rounded-xl" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="zxz-card p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="zxz-skeleton w-9 h-9 rounded-xl" />
                  <div className="space-y-2 flex-1">
                    <div className="zxz-skeleton h-3.5 w-24" />
                    <div className="zxz-skeleton h-6 w-32" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 zxz-card p-5 space-y-4">
              <div className="zxz-skeleton h-6 w-48" />
              <div className="zxz-skeleton h-56 w-full rounded-xl" />
            </div>
            <div className="lg:col-span-4 zxz-card p-5 space-y-4">
              <div className="zxz-skeleton h-6 w-36" />
              <div className="zxz-skeleton h-56 w-full rounded-xl" />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
