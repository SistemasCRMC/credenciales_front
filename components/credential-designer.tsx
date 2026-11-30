"use client"

import { printCredential } from "@/lib/print-credential"
import { prepareCredentialVersion } from "@/lib/prepare-credential-design"
import { useState, useEffect } from "react"
import {
  API_URL as DESIGN_API_URL,
  areaKey,
  captureFieldLabel,
  captureFieldSection,
  isCaptureField,
  type CredentialSection,
  designHeaders,
  valueForField,
  type DesignVersion,
} from "@/lib/credential-designs"
import { CredentialFront } from "@/components/credential-front"
import { CredentialBack } from "@/components/credential-back"
import { CredentialEditor } from "@/components/credential-editor"
import { PrinterIcon, DocumentDuplicateIcon, EyeIcon } from "@heroicons/react/24/outline"
import { Button } from "@/components/ui/button"
import axios from "axios"

export interface CredentialData {
  name: string
  email?: string
  photo: string // Esto contendrá la URL de la imagen o la cadena base64 temporalmente
  area: string
  position: string
  delegation: string
  vigencia: string
  areaColor: string
  emergencyContact: string
  parentesco: string
  telefono: string
  tipoSangre: string
  alergias: string
  curp: string
  miembroDesde: string // Campo corregido a español
  showPrinciples: boolean
  credentialId: number | null
  qrCodeUrl?: string // Nueva propiedad para la URL del QR
  customFields?: Record<string, string>
  designVersion?: DesignVersion | null
}

const defaultAreaColors = {
  VOLUNTARIADO: "#d60000",
  ADMINISTRACIÓN: "#b1b1b1",
  COMUNICACIÓN: "#b1b1b1",
  "INSTITUTO UNIVERSITARIO": "#0f843e",
  NATACIÓN: "#0f843e",
  CAPACITACIÓN: "#0f843e",
  SOCORROS: "#f79021",
  DAMAS: "#004aad",
  VETERANOS: "#004aad",
  JUVENTUD: "#004aad",
  "SERVICIOS MÉDICOS": "#319dd1",
  PREVENCIÓN: "#fac30b",
  "APOYO PSICOSOCIAL": "#7e4b96",
  MIGRACIÓN: "#5c183b",
}

// Define el estado inicial vacío de una credencial
const EMPTY_CREDENTIAL_DATA: CredentialData = {
  name: "",
  email: "",
  photo: "/placeholder.svg?height=200&width=200",
  area: "SERVICIOS MÉDICOS",
  position: "",
  delegation: "",
  vigencia: "2026",
  areaColor: defaultAreaColors["SERVICIOS MÉDICOS"],
  emergencyContact: "",
  parentesco: "",
  telefono: "",
  tipoSangre: "O+",
  alergias: "",
  curp: "",
  miembroDesde: "",
  showPrinciples: true,
  credentialId: null,
  qrCodeUrl: undefined,
  customFields: {},
}

interface CredentialDesignerProps {
  initialData?: CredentialData
  onSave?: (data: CredentialData) => Promise<CredentialData | void>
}

const API_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3001") + "/api"

const getAuthToken = () => {
  return localStorage.getItem("token")
}

const getAuthHeaders = () => {
  const token = getAuthToken()
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  }
}

export function CredentialDesigner({ initialData, onSave }: CredentialDesignerProps) {
  const [credentialData, setCredentialData] = useState<CredentialData>(initialData || EMPTY_CREDENTIAL_DATA)
  const [editorSection, setEditorSection] = useState<CredentialSection>("personal")
  const [currentSide, setCurrentSide] = useState<"front" | "back">("front")
  const [savedCredentials, setSavedCredentials] = useState<CredentialData[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [activeDesign, setActiveDesign] = useState<DesignVersion | null>(null)
  const [designLoading, setDesignLoading] = useState(true)
  const [designError, setDesignError] = useState("")
  const [designRetry, setDesignRetry] = useState(0)
  const [areaColors, setAreaColors] = useState<Record<string, string>>(defaultAreaColors)

  useEffect(() => {
    const controller = new AbortController()
    setDesignLoading(true)
    setDesignError("")
    axios
      .get(`${DESIGN_API_URL}/designs/active`, { signal: controller.signal, headers: designHeaders() })
      .then(async (response) => {
        const version = await prepareCredentialVersion(response.data.version)
        if (!controller.signal.aborted) setActiveDesign(version)
      })
      .catch((error) => {
        if (!axios.isCancel(error))
          setDesignError("No se pudo cargar el diseño vigente. Intenta cargarlo otra vez antes de guardar.")
      })
      .finally(() => {
        if (!controller.signal.aborted) setDesignLoading(false)
      })
    axios.get<{ areas: { area: string; color: string }[] }>(`${DESIGN_API_URL}/designs/areas`, {
      signal: controller.signal, headers: designHeaders(),
    }).then(({ data }) => {
      const palette: Record<string, string> = Object.fromEntries(data.areas.map(({ area, color }) => [area, color]))
      const merged = Object.fromEntries(Object.entries(defaultAreaColors).filter(([area]) =>
        !Object.keys(palette).some((stored) => areaKey(stored) === areaKey(area))))
      setAreaColors({ ...merged, ...palette })
      if (!initialData) setCredentialData((previous) => {
        const area = Object.keys(palette).find((key) => areaKey(key) === areaKey(previous.area))
        return area ? { ...previous, areaColor: palette[area] } : previous
      })
    }).catch(() => {})
    return () => controller.abort()
  }, [designRetry])

  useEffect(() => {
    if (initialData) {
      setCredentialData(initialData)
    }
  }, [initialData])

  const updateCredentialData = (
    field: keyof CredentialData,
    value: string | boolean | number | null | Record<string, string>,
  ) => {
    setCredentialData((prev) => {
      const updated = { ...prev, [field]: value }
      if (field === "area" && typeof value === "string") {
        const area = Object.keys(areaColors).find((key) => areaKey(key) === areaKey(value))
        const newColor = area ? areaColors[area] : "#dc2626"
        updated.areaColor = newColor
      }
      return updated
    })
  }

  const requiredFields = activeDesign?.document.fields.filter((field) => isCaptureField(field) && field.required)
  const photoPresent = Boolean(credentialData.photo && !credentialData.photo.startsWith("/placeholder"))
  const isComplete = (id: string) => id === "photo" ? photoPresent : Boolean(valueForField(credentialData, id).trim())
  const progress = requiredFields?.map((field) => ({
    field: field.id, label: captureFieldLabel(field.id, field), completed: isComplete(field.id),
  })) ?? [
    { field: "name", label: "Nombre", completed: isComplete("name") },
    { field: "photo", label: "Fotografía", completed: photoPresent },
    { field: "emergencyContact", label: "Emergencias", completed: isComplete("emergencyContact") },
  ]
  const updateCustomField = (id: string, value: string) => {
    setCredentialData((previous) => ({ ...previous, customFields: { ...previous.customFields, [id]: value } }))
  }

  const saveCredential = async (): Promise<CredentialData | undefined> => {
    setIsSaving(true)
    setSaveError("")

    try {
      if (designLoading || designError)
        throw new Error("Espera a que se cargue el diseño vigente antes de guardar.")
      const dataToSave = { ...credentialData, designVersion: activeDesign }
      if (onSave) {
        // Si hay una función onSave personalizada (como en renovación), usarla
        const result = await onSave(dataToSave)

        // Si onSave devuelve una credencial, usarla; si no, usar la actual
        const savedCredential = result || dataToSave

        // Actualizar el estado local con la credencial guardada
        setCredentialData(savedCredential)

        return savedCredential
      } else {
        // Lógica original para crear nueva credencial
        const userDataString = localStorage.getItem("user")
        let usuario_id: number | null = null
        let userEmail: string | null = null

        if (userDataString) {
          try {
            const userData = JSON.parse(userDataString)
            usuario_id = userData.id
            userEmail = userData.email
            console.log("Datos de usuario de localStorage:", { usuario_id, userEmail })
          } catch (e) {
            console.error("Error al parsear user data de localStorage:", e)
            setSaveError("Error interno: No se pudo obtener la información del usuario.")
            return undefined
          }
        } else {
          console.warn("No se encontró 'user' en localStorage. El usuario no está logueado.")
          setSaveError("No se pudo guardar la credencial: Usuario no autenticado. Por favor, inicia sesión.")
          return undefined
        }

        const enabled = new Set(activeDesign?.document.fields.filter(isCaptureField).map((field) => field.id))
        const capture = (id: keyof CredentialData) => !activeDesign || enabled.has(id) ? credentialData[id] : null
        const customFields = Object.fromEntries(Object.entries(credentialData.customFields || {}).filter(
          ([id]) => !activeDesign || enabled.has(id),
        ))
        const backendData = {
          nombre_completo: credentialData.name,
          correo: activeDesign?.document.fields.some((field) => field.enabled && field.id === "email") ? credentialData.email || null : userEmail,
          area: credentialData.area,
          color_area: credentialData.areaColor,
          vigencia: credentialData.vigencia,
          contacto_emergencia: capture("emergencyContact"),
          parentesco: capture("parentesco"),
          telefono_emergencia: capture("telefono"),
          tipo_sangre: capture("tipoSangre"),
          alergias: capture("alergias"),
          curp: capture("curp"),
          miembro_desde: capture("miembroDesde"), // Incluir el nuevo campo en español
          fotografia_base64: credentialData.photo,
          custom_fields: {
            ...customFields,
          },
          design_version_id: activeDesign?.id ?? null,
          usuario_id: usuario_id,
        }

        console.log("Datos a enviar al backend:", backendData)

        const headers = getAuthHeaders()

        const response = await axios.post(`${API_URL}/credentials`, backendData, { headers })
        console.log("Respuesta del backend (POST):", response.data)

        if (response.status === 201) {
          const newCredential = {
            ...dataToSave,
            customFields: response.data.custom_fields || credentialData.customFields,
            credentialId: response.data.credentialId,
            areaColor: response.data.color_area || dataToSave.areaColor,
            photo: response.data.fotografia_url || credentialData.photo,
            qrCodeUrl: response.data.qr_codigo_url, // Añadir la URL del QR
          }
          setSavedCredentials((prev) => [...prev, newCredential])
          // Resetear el formulario a un estado vacío para la siguiente credencial
          const defaultArea = Object.keys(areaColors).find((key) => areaKey(key) === areaKey(EMPTY_CREDENTIAL_DATA.area))
          setCredentialData({ ...EMPTY_CREDENTIAL_DATA, areaColor: defaultArea ? areaColors[defaultArea] : EMPTY_CREDENTIAL_DATA.areaColor })
          console.log("Nueva credencial guardada y formulario reseteado:", newCredential)
          return newCredential
        } else {
          throw new Error(response.data.message || "Error al crear credencial")
        }
      }
    } catch (error: any) {
      console.error("Error al guardar credencial:", error)
      let errorMessage = "Error al guardar la credencial"
      if (error.response?.data?.message) {
        errorMessage = error.response.data.message
      } else if (error.response?.status === 401) {
        errorMessage = "Sesión expirada. Por favor, inicia sesión nuevamente."
      } else if (error.response?.status === 400) {
        errorMessage = "Datos inválidos. Por favor, revisa la información ingresada."
        if (error.response?.data?.errors) {
          errorMessage += " Errores: " + JSON.stringify(error.response.data.errors)
        }
      } else if (error.response?.status === 500) {
        errorMessage = "Error del servidor. Intenta más tarde."
      } else if (error.message) {
        errorMessage = error.message
      }
      setSaveError(errorMessage)
      throw error
    } finally {
      setIsSaving(false)
    }
  }

  const handlePrint = async () => {
    const missing = requiredFields?.find((field) => !isComplete(field.id))
    if (missing && activeDesign) {
      handleSectionChange(captureFieldSection(activeDesign.document, missing.id))
      setSaveError(`Completa el dato «${captureFieldLabel(missing.id, missing)}».`)
      return
    }
    setIsPrinting(true)
    try {
      await printCredential(saveCredential)
    } catch (error) {
      setSaveError(
        axios.isAxiosError(error)
          ? error.response?.data?.message || "No se pudo guardar la credencial. Intenta nuevamente."
          : error instanceof Error
            ? error.message
            : "No se pudo preparar la impresión.",
      )
    } finally {
      setIsPrinting(false)
    }
  }

  const handleSectionChange = (section: CredentialSection) => {
    setEditorSection(section)
    setCurrentSide(section === "emergency" ? "back" : "front")
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <div className="container mx-auto px-4 py-2">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-7xl mx-auto pt-0">
          <div className="order-2 lg:order-1">
            {designLoading ? (
              <p role="status" className="p-6 bg-white border rounded-xl">
                Cargando diseño vigente...
              </p>
            ) : (
              <CredentialEditor
                design={activeDesign?.document}
                activeSection={editorSection}
                data={credentialData}
                onUpdate={updateCredentialData}
                onUpdateCustom={updateCustomField}
                areaColors={areaColors}
                onSectionChange={handleSectionChange}
              />
            )}
          </div>
          <div className="order-1 lg:order-2">
            <div className="sticky top-6">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 mb-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-slate-900">Vista Previa</h3>
                  <div className="flex items-center space-x-2">
                    <Button
                      onClick={handlePrint}
                      size="sm"
                      className="bg-red-600 hover:bg-red-700 text-white"
                      disabled={isSaving || isPrinting || designLoading || !!designError}
                    >
                      <PrinterIcon className="h-4 w-4 mr-2" />
                      {isSaving ? "Guardando..." : "Imprimir"}
                    </Button>
                  </div>
                </div>
                {designError && (
                  <div role="alert" className="bg-red-50 text-red-800 p-3 rounded mb-4">
                    {designError}
                    <Button
                      variant="outline"
                      className="mt-2"
                      onClick={() => setDesignRetry((value) => value + 1)}
                    >
                      Cargar diseño nuevamente
                    </Button>
                  </div>
                )}
                {saveError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-md text-sm mb-4">
                    {saveError}
                  </div>
                )}
                <div className="flex bg-slate-100 rounded-lg p-1">
                  <button
                    onClick={() => setCurrentSide("front")}
                    className={`flex-1 flex items-center justify-center px-4 py-2 rounded-md text-sm font-medium transition-all ${
                      currentSide === "front"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <EyeIcon className="h-4 w-4 mr-2" />
                    Frontal
                  </button>
                  <button
                    onClick={() => setCurrentSide("back")}
                    className={`flex-1 flex items-center justify-center px-4 py-2 rounded-md text-sm font-medium transition-all ${
                      currentSide === "back"
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <DocumentDuplicateIcon className="h-4 w-4 mr-2" />
                    Trasera
                  </button>
                </div>
              </div>
              {!designLoading && !designError && (
                <div className="bg-white rounded-xl shadow-lg border border-slate-200 p-6">
                  <div id="credential-print-area" className="flex justify-center">
                    {currentSide === "front" ? (
                      <CredentialFront data={credentialData} template={activeDesign?.document} />
                    ) : (
                      <CredentialBack data={credentialData} template={activeDesign?.document} />
                    )}
                  </div>
                </div>
              )}

              <div className="mt-6 bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                <h4 className="text-sm font-medium text-slate-900 mb-3">Progreso de Completado</h4>
                <div className="space-y-2">
                  {progress.map((item) => (
                    <div key={item.field} className="flex items-center justify-between">
                      <span className="text-sm text-slate-600">{item.label}</span>
                      <div
                        role="img"
                        aria-label={item.completed ? "Completo" : "Pendiente"}
                        className={`w-3 h-3 rounded-full ${item.completed ? "bg-green-500" : "bg-slate-300"}`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
