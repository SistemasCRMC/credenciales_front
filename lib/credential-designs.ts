import type { CredentialData } from "@/components/credential-designer"
import { retiredCaptureFieldIds, type DesignDocument } from "@/lib/credential-design-schema"
export type { DesignDocument } from "@/lib/credential-design-schema"
export type DesignField = DesignDocument["fields"][number]
export type DesignElement = DesignDocument["front"]["elements"][number]
export type DesignSide = "front" | "back"
export interface DesignVersion {
  id: number
  name: string
  document: DesignDocument
  createdAt: string
  createdBy: number
}
export interface DesignHistoryItem {
  id: number
  name: string
  author: string
  createdAt: string
  lastActivatedAt: string | null
}
export const API_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3001") + "/api"
export function designHeaders() {
  return { Authorization: `Bearer ${localStorage.getItem("token") || ""}` }
}
export const fieldLabels: Record<string, string> = {
  name: "Nombre completo",
  photo: "Fotografía",
  area: "Área",
  vigencia: "Vigencia",
  position: "Puesto",
  delegation: "Delegación",
  emergencyContact: "Contacto de emergencia",
  parentesco: "Parentesco",
  telefono: "Teléfono de emergencia",
  tipoSangre: "Tipo de sangre",
  alergias: "Alergias",
  curp: "CURP o NSS",
  miembroDesde: "Miembro desde",
  email: "Correo electrónico",
}
export function isCaptureField(field: DesignField) {
  return field.enabled && !retiredCaptureFieldIds.includes(field.id)
}

export const legacyCaptureFields: Record<string, string> = {
  name: "Nombre",
  photo: "Fotografía",
  area: "Área de Trabajo",
  vigencia: "Vigencia",
  miembroDesde: "Miembro Desde",
  emergencyContact: "Contacto de Emergencia",
  parentesco: "Parentesco",
  telefono: "Teléfono",
  tipoSangre: "Tipo de Sangre",
  alergias: "Alergias",
  curp: "CURP O NSS",
}

const emergencyFields = ["miembroDesde", "emergencyContact", "parentesco", "telefono", "tipoSangre", "alergias", "curp"]
export type CredentialSection = "personal" | "emergency"

export function captureFieldLabel(id: string, field?: DesignField) {
  return field && field.label !== fieldLabels[id]
    ? field.label
    : legacyCaptureFields[id] ?? field?.label ?? fieldLabels[id] ?? id
}

export function captureFieldSection(document: DesignDocument, id: string): CredentialSection {
  if (emergencyFields.includes(id)) return "emergency"
  if (Object.hasOwn(legacyCaptureFields, id)) return "personal"
  const isPlaced = (side: DesignSide) => document[side].elements.some((element) => element.visible && element.fieldId === id)
  return isPlaced("back") && !isPlaced("front") ? "emergency" : "personal"
}

export const generatedFieldLabels = { credentialId: "ID de credencial", verificationFolio: "Folio de verificación" }
export const coreFields = ["name", "photo", "area", "vigencia"]
export const dimensions = (orientation: DesignDocument["orientation"]) =>
  orientation === "horizontal"
    ? { width: 380, height: 240, widthMm: 86, heightMm: 54 }
    : { width: 240, height: 380, widthMm: 54, heightMm: 86 }
export function makeElement(
  kind: DesignElement["kind"],
  overrides: Partial<DesignElement> = {},
): DesignElement {
  return {
    id: `element_${crypto.randomUUID()}`,
    kind,
    text: kind === "text" ? "Escribe aquí" : "",
    x: 5,
    y: 5,
    width: kind === "photo" || kind === "qr" ? 25 : 60,
    height: kind === "photo" || kind === "qr" ? 30 : 12,
    fontSize: 14,
    color: "#1e293b",
    bold: false,
    align: "left",
    visible: true,
    ...overrides,
  }
}
export function newDesign(): DesignDocument {
  return {
    orientation: "horizontal",
    fields: Object.entries(fieldLabels).filter(([id]) => id !== "email" && !retiredCaptureFieldIds.includes(id)).map(([id, label]) => ({
      id,
      label,
      type: "text",
      enabled: true,
      required: coreFields.includes(id),
    })),
    front: {
      background: "",
      elements: [
        makeElement("text", {
          text: "CRUZ ROJA MEXICANA",
          x: 5,
          y: 8,
          width: 65,
          fontSize: 17,
          bold: true,
          color: "#b91c1c",
        }),
        makeElement("photo", { x: 71, y: 22, width: 24, height: 48 }),
        makeElement("field", {
          fieldId: "name",
          x: 5,
          y: 32,
          width: 64,
          height: 20,
          fontSize: 20,
          bold: true,
        }),
        makeElement("field", { fieldId: "area", text: "ÁREA: ", x: 5, y: 66, width: 66, fontSize: 12 }),
        makeElement("field", {
          fieldId: "vigencia",
          text: "VIGENCIA: ",
          x: 5,
          y: 82,
          width: 52,
          fontSize: 10,
        }),
        makeElement("field", {
          fieldId: "credentialId",
          text: "ID: ",
          x: 73,
          y: 82,
          width: 22,
          fontSize: 10,
        }),
      ],
    },
    back: {
      background: "",
      elements: [
        makeElement("text", {
          text: "DATOS DE EMERGENCIA",
          x: 5,
          y: 6,
          width: 90,
          height: 10,
          fontSize: 14,
          bold: true,
          color: "#b91c1c",
        }),
        ...[
          "emergencyContact",
          "parentesco",
          "telefono",
          "tipoSangre",
          "alergias",
          "curp",
          "miembroDesde",
        ].map((fieldId, i) =>
          makeElement("field", {
            fieldId,
            text: `${fieldLabels[fieldId]}: `,
            x: 5,
            y: 20 + i * 9,
            width: 63,
            height: 8,
            fontSize: 9,
          }),
        ),
        makeElement("qr", { x: 72, y: 24, width: 23, height: 38 }),
        makeElement("text", {
          text: "Valida la autenticidad",
          x: 69,
          y: 64,
          width: 28,
          height: 16,
          fontSize: 8,
          align: "center",
        }),
      ],
    },
  }
}
export function valueForField(data: CredentialData, id: string): string {
  if (id === "credentialId") return data.credentialId ? String(data.credentialId).padStart(2, "0") : ""
  if (id === "verificationFolio") {
    const year = data.vigencia.match(/\b\d{4}\b/)?.[0]
    return data.credentialId && year ? `CRM-BACK-${year}-${String(data.credentialId).padStart(4, "0")}` : ""
  }
  const value = Object.prototype.hasOwnProperty.call(data, id)
    ? (data as unknown as Record<string, unknown>)[id]
    : undefined
  return typeof value === "string" ? value : data.customFields?.[id] || ""
}
export function designFontStack(font: NonNullable<DesignElement["fontFamily"]>) {
  if (font === "Georgia" || font === "Times New Roman") return `"${font}", serif`
  if (font === "Courier New") return `"${font}", monospace`
  if (font === "Calibri") return `"${font}", Carlito, sans-serif`
  return `"${font}", sans-serif`
}

let areaMeasureContext: CanvasRenderingContext2D | null = null

function areaTextMetrics(element: DesignElement, fontSize = element.fontSize) {
  const text = element.text + formatDesignValue("INSTITUTO UNIVERSITARIO", element.textCase)
  if (!areaMeasureContext && typeof document !== "undefined") {
    areaMeasureContext = document.createElement("canvas").getContext("2d")
  }
  if (!areaMeasureContext) return { width: Array.from(text).length * fontSize * .62, baseline: fontSize * .9 }
  areaMeasureContext.font = `${element.bold ? 700 : 400} ${fontSize}px ${element.fontFamily ? designFontStack(element.fontFamily) : "Arial, sans-serif"}`
  const metrics = areaMeasureContext.measureText(text)
  const baseline = Math.floor((fontSize * 1.15 + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2)
  return { width: metrics.width, baseline: Number.isFinite(baseline) ? baseline : fontSize * .9 }
}

export function areaTypography(element: DesignElement, size: ReturnType<typeof dimensions>, padding: number) {
  const reference = areaTextMetrics(element)
  const scale = Math.min(1, Math.max(1, element.width * size.width / 100 - padding - 2) / Math.max(1, reference.width))
  const fontSize = element.fontSize * scale
  const baseline = element.areaBaseline === undefined ? undefined : element.areaBaseline * size.height / 100
  if (baseline === undefined) return { fontSize, topPadding: 0 }
  const textBaseline = scale === 1 ? reference.baseline : areaTextMetrics(element, fontSize).baseline
  return { fontSize, topPadding: Math.max(0, baseline - textBaseline) }
}

export function fitImportedArea(face: DesignDocument["front"], orientation: DesignDocument["orientation"]) {
  const size = dimensions(orientation)
  return face.elements.map((element) => {
    if (element.kind !== "field" || element.fieldId !== "area") return element
    const adjacent = face.elements.filter((other) => other.kind !== "areaDecoration" && other.visible
      && other.x > element.x && other.y < element.y + element.height
      && other.y + other.height > element.y)
    const maxRight = Math.min(97.5, ...adjacent.map((other) => other.x - 2))
    const wanted = (areaTextMetrics(element).width + 3) / size.width * 100
    const width = Math.max(element.width, Math.min(wanted, maxRight - element.x))
    return width === element.width ? element : { ...element, width }
  })
}

export function formatDesignValue(value: string, mode: DesignElement["textCase"]) {
  const lower = (input: string) => input.toLocaleLowerCase("es-MX")
  const upper = (input: string) => input.toLocaleUpperCase("es-MX")
  const firstLetter = (input: string, change: (letter: string) => string) => input.replace(/\p{L}/u, change)
  switch (mode) {
    case "upper": return upper(value)
    case "lower": return lower(value)
    case "title": return lower(value).replace(/(^|[^\p{L}\p{M}])(\p{L})/gu, (_, prefix, letter) => prefix + upper(letter))
    case "lowerTitle": return value.replace(/(^|[^\p{L}\p{M}])(\p{L})/gu, (_, prefix, letter) => prefix + lower(letter))
    case "sentence": return firstLetter(value, upper)
    case "lowerFirst": return firstLetter(value, lower)
    default: return value
  }
}

export function areaKey(area: string) {
  return area.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleUpperCase("es-MX")
}

export const sampleData: CredentialData = {
  name: "MARÍA FERNANDA LÓPEZ",
  photo: "",
  area: "SERVICIOS MÉDICOS",
  position: "Coordinadora",
  delegation: "DELEGACIÓN CANCÚN",
  vigencia: String(new Date().getFullYear()),
  areaColor: "#319dd1",
  emergencyContact: "Contacto de ejemplo",
  parentesco: "Hermana",
  telefono: "Teléfono de ejemplo",
  tipoSangre: "O+",
  alergias: "Sin alergias",
  curp: "CURP DE EJEMPLO",
  miembroDesde: "2018",
  showPrinciples: true,
  credentialId: 48,
  customFields: {},
}
export const blankDesignData: CredentialData = {
  ...sampleData, name: "", area: "", areaColor: "", position: "", delegation: "", vigencia: "", email: "",
  emergencyContact: "", parentesco: "", telefono: "", tipoSangre: "", alergias: "", curp: "",
  miembroDesde: "", credentialId: null, customFields: {},
}
export const formatDesignDate = (date: string) =>
  new Intl.DateTimeFormat("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Cancun",
  }).format(new Date(date))
