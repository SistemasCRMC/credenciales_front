"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { DashboardHeader } from "@/components/dashboard-header"
import { RouteGuard } from "@/components/route-guard"
import { getUserFromStorage } from "@/lib/auth"
import { DocumentPlusIcon, ArrowPathIcon, ClipboardDocumentListIcon, IdentificationIcon, UserGroupIcon } from "@heroicons/react/24/outline"

const cardColors = {
  red: { icon: "bg-red-100 text-red-600", title: "group-hover:text-red-600" },
  blue: { icon: "bg-blue-100 text-blue-600", title: "group-hover:text-blue-600" },
  green: { icon: "bg-green-100 text-green-600", title: "group-hover:text-green-600" },
  amber: { icon: "bg-amber-100 text-amber-700", title: "group-hover:text-amber-700" },
  purple: { icon: "bg-purple-100 text-purple-600", title: "group-hover:text-purple-600" },
}

function DashboardCard({ href, title, description, icon: Icon, color }: {
  href: string
  title: string
  description: string
  icon: typeof DocumentPlusIcon
  color: keyof typeof cardColors
}) {
  const colors = cardColors[color]
  return (
    <Link href={href} className="group block h-full rounded-xl border border-gray-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md">
      <div className={`mb-4 flex w-fit rounded-lg p-3 ${colors.icon}`}>
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className={`mb-2 text-lg font-semibold text-gray-900 transition-colors ${colors.title}`}>{title}</h3>
      <p className="text-sm text-gray-600">{description}</p>
    </Link>
  )
}

export default function DashboardPage() {
  const [user, setUser] = useState<{ name: string; rol: string } | null>(null)

  useEffect(() => {
    const userData = getUserFromStorage()
    if (userData) {
      setUser({
        name: userData.nombre,
        rol: userData.rol,
      })
      console.log("DashboardPage: Rol del usuario en estado:", userData.rol)
    }
  }, [])

  return (
    <RouteGuard requiredRole="usuario">
      <div className="min-h-screen bg-gray-50">
        <DashboardHeader />
        <main className="container mx-auto px-4 py-8">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-red-700 mb-2">Qué alegría verte{user?.name ? `, ${user.name}` : ""}</h1>
            <p className="text-gray-600">
              {user?.rol === "admin"
                ? "Panel de administración del sistema de credenciales"
                : "Sistema de gestión de credenciales Cruz Roja"}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <DashboardCard
              href="/emission"
              title="Emitir Credencial"
              description="Crear una nueva credencial para un empleado"
              icon={DocumentPlusIcon}
              color="red"
            />
            <DashboardCard
              href="/renewal"
              title="Renovar Credencial"
              description="Actualizar una credencial existente"
              icon={ArrowPathIcon}
              color="blue"
            />
            {user?.rol === "admin" && (
              <>
                <DashboardCard
                  href="/bitacora"
                  title="Bitácora"
                  description="Ver historial y gestionar credenciales"
                  icon={ClipboardDocumentListIcon}
                  color="green"
                />
                <DashboardCard
                  href="/designs"
                  title="Diseño de Credenciales"
                  description="Editar frente, reverso y datos. Recuperar diseños anteriores."
                  icon={IdentificationIcon}
                  color="amber"
                />
                <DashboardCard
                  href="/admin/users"
                  title="Gestión de Usuarios"
                  description="Administrar usuarios y restablecer contraseñas"
                  icon={UserGroupIcon}
                  color="purple"
                />
              </>
            )}
          </div>
        </main>
      </div>
    </RouteGuard>
  )
}
