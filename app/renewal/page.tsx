"use client"

import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { CredentialLog } from "@/components/credential-log"
import Link from "next/link"
import { DashboardHeader } from "@/components/dashboard-header"
import { RouteGuard } from "@/components/route-guard"
import { Button } from "@/components/ui/button"
import { ArrowLeftIcon } from "@heroicons/react/24/outline"
import { CredentialDesigner, type CredentialData } from "@/components/credential-designer"
import axios from "axios"
import { convertBackendToCredentialData, type StoredCredential } from "@/lib/credential-data"

// Añadir "/api" al final de la URL del backend
const API_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3001") + "/api"

// Función para obtener el token de autenticación
const getAuthToken = () => {
  return localStorage.getItem("token")
}

// Función para obtener headers con autenticación
const getAuthHeaders = () => {
  const token = getAuthToken()
  return {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  }
}

const RenewalContent = () => {
  const searchParams = useSearchParams()
  const credentialId = searchParams.get("credentialId")
  const [refreshKey, setRefreshKey] = useState(0)
  const editorRef = useRef<HTMLDivElement>(null)
  const [foundCredential, setFoundCredential] = useState<CredentialData | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [isUpdating, setIsUpdating] = useState(false)

  const selectCredential = useCallback(async (id: number, signal?: AbortSignal) => {
    setSearchError(null)
    setFoundCredential(null)
    setIsSearching(true)
    try {
      const response = await axios.get<StoredCredential>(`${API_URL}/credentials/${id}`, { ...getAuthHeaders(), signal })
      if (!signal?.aborted) setFoundCredential(convertBackendToCredentialData(response.data))
    } catch (error: any) {
      if (axios.isCancel(error)) return
      setSearchError(error.response?.data?.message || "No se pudo cargar la credencial. Intenta nuevamente.")
    } finally {
      if (!signal?.aborted) setIsSearching(false)
    }
  }, [])

  useEffect(() => {
    if (!credentialId) return
    if (!/^[1-9]\d*$/.test(credentialId) || !Number.isSafeInteger(Number(credentialId))) {
      setSearchError("El ID de credencial no es válido.")
      return
    }
    const controller = new AbortController()
    void selectCredential(Number(credentialId), controller.signal)
    return () => controller.abort()
  }, [credentialId, selectCredential])

  useEffect(() => {
    if (foundCredential) editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [foundCredential?.credentialId])

  // Función para manejar la actualización de la credencial desde el diseñador
  const handleCredentialUpdate = async (updatedData: CredentialData): Promise<CredentialData> => {
    setIsUpdating(true)
    try {
      // Obtener datos del usuario logueado
      const userDataString = localStorage.getItem("user")
      let usuario_id: number | null = null
      let userEmail: string | null = null

      if (userDataString) {
        try {
          const userData = JSON.parse(userDataString)
          usuario_id = userData.id
          userEmail = userData.email
        } catch (e) {
          console.error("Error al parsear user data de localStorage:", e)
          alert("Error interno: No se pudo obtener la información del usuario.")
          throw new Error("Error al parsear datos de usuario")
        }
      } else {
        alert("No se pudo actualizar la credencial: Usuario no autenticado. Por favor, inicia sesión.")
        throw new Error("Usuario no autenticado")
      }

      // Convertir los datos del frontend al formato del backend
      const backendData = {
        nombre_completo: updatedData.name,
        correo: updatedData.designVersion ? updatedData.email || null : userEmail || null,
        area: updatedData.area,
        color_area: updatedData.areaColor,
        vigencia: updatedData.vigencia,
        contacto_emergencia: updatedData.emergencyContact || null,
        parentesco: updatedData.parentesco || null,
        telefono_emergencia: updatedData.telefono || null,
        tipo_sangre: updatedData.tipoSangre || null,
        alergias: updatedData.alergias || null,
        curp: updatedData.curp || null,
        miembro_desde: updatedData.miembroDesde || null,
        custom_fields: {...updatedData.customFields,position:updatedData.position,delegation:updatedData.delegation},
        design_version_id: updatedData.designVersion?.id ?? null,
        // Solo enviar fotografia_base64 si es realmente base64 (nueva foto)
        fotografia_base64: updatedData.photo && updatedData.photo.startsWith("data:") ? updatedData.photo : null,
        // Enviar la URL actual si no es base64 (foto existente)
        fotografia_url_current:
          updatedData.photo && updatedData.photo.startsWith("http")
            ? updatedData.photo
            : updatedData.photo === "/placeholder.svg?height=200&width=200"
              ? null
              : updatedData.photo,
        usuario_id: usuario_id,
      }

      console.log("Frontend: Datos a enviar al backend para actualización:", backendData)

      const response = await axios.put(
        `${API_URL}/credentials/${updatedData.credentialId}`,
        backendData,
        getAuthHeaders(),
      )

      console.log("Frontend: Respuesta de actualización:", response.data)

      if (response.status === 200) {
        console.log("Credencial actualizada exitosamente")

        // Crear la credencial actualizada con la nueva URL de foto y QR si cambió
        const updatedCredential = {
          ...updatedData,
          areaColor: response.data.color_area || updatedData.areaColor,
          photo: response.data.fotografia_url || updatedData.photo,
          qrCodeUrl: response.data.qr_codigo_url || updatedData.qrCodeUrl, // Actualizar QR
        }

        // Actualizar el estado local
        setFoundCredential(updatedCredential)
        setRefreshKey((value) => value + 1)

        // Devolver la credencial actualizada para que printCredential pueda usarla
        return updatedCredential
      } else {
        alert("Error al actualizar la credencial: " + (response.data.message || "Error desconocido"))
        throw new Error(response.data.message || "Error desconocido")
      }
    } catch (error: any) {
      console.error("Error al actualizar credencial:", error)
      let errorMessage = "Error al actualizar la credencial"
      if (error.response?.data?.message) {
        errorMessage = error.response.data.message
      } else if (error.response?.status === 401) {
        errorMessage = "Sesión expirada. Por favor, inicia sesión nuevamente."
      } else if (error.response?.status === 500) {
        errorMessage = "Error del servidor. Intenta más tarde."
      }
      alert(errorMessage)
      throw error // Propagar el error para que saveCredential lo maneje
    } finally {
      setIsUpdating(false)
    }
  }

  return (
      <div className="min-h-screen bg-gray-50">
        <DashboardHeader />
        <main className="container mx-auto px-4 py-8">
          <div className="flex items-center justify-between mb-6">
            <h1 className="text-3xl font-bold text-red-700">Renovación de Credenciales</h1>
            <Link href="/dashboard" passHref>
              <Button variant="outline" className="bg-transparent text-red-600 hover:bg-red-50 border-red-600">
                <ArrowLeftIcon className="h-4 w-4 mr-2" />
                Regresar
              </Button>
            </Link>
          </div>

          <div className="mb-8">
            <h2 className="text-lg font-semibold text-slate-900 mb-2">Buscar credencial en la bitácora</h2>
            <p className="text-sm text-gray-600 mb-4">Busca por nombre, CURP o ID y pulsa Renovar en la credencial que deseas actualizar.</p>
            <CredentialLog onRenew={selectCredential} isRenewing={isSearching || isUpdating} refreshKey={refreshKey} />
          </div>
          {searchError && (
            <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md mb-6">
              {searchError}
            </div>
          )}
          {isSearching && <p role="status" className="text-center py-6 text-gray-600">Cargando credencial...</p>}

          {foundCredential ? (
            <div ref={editorRef} className="max-w-7xl mx-auto pt-0 scroll-mt-6">
              <h2 className="text-lg font-semibold mb-4">Renovar: {foundCredential.name} (ID: {foundCredential.credentialId})</h2>
              <CredentialDesigner key={foundCredential.credentialId} initialData={foundCredential} onSave={handleCredentialUpdate} />
            </div>
          ) : (
            <div className="text-center py-12 text-gray-500">
              <p className="text-lg">Selecciona una credencial de la bitácora para renovarla.</p>
              <p className="text-sm mt-2">Los cambios se guardarán al completar la renovación en el editor.</p>
            </div>
          )}
        </main>
      </div>
  )
}

export default function RenewalPage() {
  return (
    <RouteGuard requiredRole="usuario">
      <Suspense fallback={<p className="text-center py-12">Cargando renovación...</p>}>
        <RenewalContent />
      </Suspense>
    </RouteGuard>
  )
}
