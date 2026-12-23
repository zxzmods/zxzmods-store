"use client";

import React from "react";

export function FinancialDashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="zxz-skeleton h-6 w-64" />
          <div className="zxz-skeleton h-4 w-80 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <div className="zxz-skeleton h-10 w-32 rounded-xl" />
          <div className="zxz-skeleton h-10 w-40 rounded-xl" />
        </div>
      </div>

      {/* Multi-month bar skeleton */}
      <div className="zxz-card p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="zxz-skeleton h-8 w-14 rounded-lg" />
          ))}
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="zxz-card p-5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="zxz-skeleton w-9 h-9 rounded-xl" />
              <div className="space-y-2 flex-1">
                <div className="zxz-skeleton h-3.5 w-28" />
                <div className="zxz-skeleton h-6 w-36" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tax Comparator skeleton */}
      <div className="zxz-card p-5 space-y-4">
        <div className="zxz-skeleton h-5 w-60" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 space-y-3">
            <div className="zxz-skeleton h-28 w-full rounded-xl" />
            <div className="zxz-skeleton h-28 w-full rounded-xl" />
          </div>
          <div className="lg:col-span-6">
            <div className="zxz-skeleton h-56 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
