"use client"

import { CredentialLog } from "@/components/credential-log"
import { RouteGuard } from "@/components/route-guard"

export default function BitacoraPage() {
  return (
    <RouteGuard requiredRole="admin">
      <div className="container mx-auto px-4">
        <CredentialLog allowStatusChanges allowPrinting />
      </div>
    </RouteGuard>
  )
}
