import type { CredentialData } from "@/components/credential-designer"
import type { DesignVersion } from "@/lib/credential-designs"

export interface StoredCredential {
  id: number
  estado: "emitida" | "renovada" | "deshabilitada"
  nombre_completo?: string | null
  correo?: string | null
  fotografia_url?: string | null
  area?: string | null
  vigencia?: string | number | null
  color_area?: string | null
  contacto_emergencia?: string | null
  parentesco?: string | null
  telefono_emergencia?: string | null
  tipo_sangre?: string | null
  alergias?: string | null
  curp?: string | null
  qr_codigo_url?: string | null
  miembro_desde?: string | null
  custom_fields?: Record<string, string> | null
  design_version?: DesignVersion | null
}

export function convertBackendToCredentialData(backendData: StoredCredential): CredentialData {
  return {
    name: backendData.nombre_completo || "",
    email: backendData.correo || "",
    photo: backendData.fotografia_url || "/placeholder.svg?height=200&width=200",
    area: backendData.area || "SERVICIOS MEDICOS",
    position: backendData.custom_fields?.position || "",
    delegation: backendData.custom_fields?.delegation || "DELEGACION CANCUN",
    vigencia: String(backendData.vigencia || "2026"),
    areaColor: backendData.color_area || "#2563eb",
    emergencyContact: backendData.contacto_emergencia || "",
    parentesco: backendData.parentesco || "",
    telefono: backendData.telefono_emergencia || "",
    tipoSangre: backendData.tipo_sangre || "O+",
    alergias: backendData.alergias || "",
    curp: backendData.curp || "",
    showPrinciples: true,
    credentialId: backendData.id || null,
    qrCodeUrl: backendData.qr_codigo_url || undefined, // Añadir la URL del QR
    miembroDesde: backendData.miembro_desde || "",
    customFields: backendData.custom_fields || {},
    designVersion: backendData.design_version || null,
  }
}
