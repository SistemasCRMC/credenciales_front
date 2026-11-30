"use client"

import { RouteGuard } from "@/components/route-guard"
import { DashboardHeader } from "@/components/dashboard-header"
import { DesignStudio } from "@/components/design-studio"
export default function DesignsPage() {
  return (
    <RouteGuard requiredRole="admin">
      <div className="min-h-screen bg-slate-50">
        <DashboardHeader />
        <DesignStudio />
      </div>
    </RouteGuard>
  )
}
