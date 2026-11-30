import { z } from "zod"

export const generatedFieldIds = ["credentialId", "verificationFolio"] as const
export const retiredCaptureFieldIds = ["position", "delegation"]
export const coreFieldIds = ["name", "photo", "area", "vigencia"]
export const builtinFieldIds = [
  ...coreFieldIds,
  "position",
  "delegation",
  "emergencyContact",
  "parentesco",
  "telefono",
  "tipoSangre",
  "alergias",
  "curp",
  "miembroDesde",
  "email",
]
const id = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/)
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/)
const image = z
  .string()
  .max(2_100_000)
  .refine(
    (value) => value === "" || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value),
    "Usa una imagen PNG, JPG o WebP válida.",
  )
export const fontFamilies = ["Arial", "Calibri", "Verdana", "Georgia", "Times New Roman", "Courier New", "Impact"] as const
export const textCases = ["original", "upper", "lower", "title", "lowerTitle", "sentence", "lowerFirst"] as const
export const areaStyles = ["text", "fill", "outline", "ellipse", "ellipseOutline", "topLine", "bottomLine"] as const

export function fieldWords(label: string) {
  return label
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .match(/[a-z0-9]+/g) || []
}

export function extraFieldId(label: string) {
  const [first, ...rest] = fieldWords(label)
  if (!first) return ""
  return ("extra_" + first + rest.map((word) => word[0].toUpperCase() + word.slice(1)).join("")).slice(0, 64)
}

const mask = z.string().max(300_000).regex(/^data:image\/(png|webp);base64,[A-Za-z0-9+/]+=*$/)
const element = z.object({
  id,
  kind: z.enum(["text", "field", "photo", "qr", "areaDecoration"]),
  fieldId: id.optional(),
  text: z.string().max(2500).default(""),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  width: z.number().min(0.1).max(100),
  height: z.number().min(0.1).max(100),
  fontSize: z.number().min(5).max(60),
  color,
  bold: z.boolean(),
  fontFamily: z.enum(fontFamilies).optional(),
  textCase: z.enum(textCases).optional(),
  areaStyle: z.enum(areaStyles).optional(),
  areaMask: mask.optional(),
  areaBaseline: z.number().min(0).max(100).optional(),
  roundPhoto: z.boolean().optional(),
  photoForeground: mask.nullable().optional(),
  photoCorners: z.object({
    top: z.number().min(0).max(50),
    bottom: z.number().min(0).max(50),
  }).optional(),
  align: z.enum(["left", "center", "right"]),
  visible: z.boolean(),
})
const corner = z.number().min(0).max(15)
const side = z.object({
  background: image,
  elements: z.array(element).max(80),
  areaMasksClean: z.boolean().optional(),
  cornerRadii: z.tuple([corner, corner, corner, corner]).optional(),
})
export const designSchema = z
  .object({
    orientation: z.enum(["horizontal", "vertical"]),
    fields: z
      .array(
        z.object({
          id,
          label: z.string().trim().min(1).max(80),
          type: z.enum(["text", "number", "date"]),
          enabled: z.boolean(),
          required: z.boolean(),
        }),
      )
      .max(60),
    imported: z.boolean().optional(),
    front: side,
    back: side,
  })
  .superRefine((doc, ctx) => {
    const ids = doc.fields.map((f) => f.id)
    if (new Set(ids.map((key) => key.toLowerCase())).size !== ids.length) ctx.addIssue({ code: "custom", message: "Hay datos repetidos." })
    for (const field of doc.fields) {
      if (!builtinFieldIds.includes(field.id) && !/^extra_[a-zA-Z0-9_-]+$/.test(field.id))
        ctx.addIssue({ code: "custom", message: "El identificador de un dato no es válido." })
    }
    for (const key of coreFieldIds)
      if (!doc.fields.some((f) => f.id === key && f.enabled && f.required))
        ctx.addIssue({
          code: "custom",
          message: "Nombre, fotografía, área y vigencia deben conservarse para registrar la credencial.",
        })
    for (const face of [doc.front, doc.back]) {
      if (new Set(face.elements.map((e) => e.id)).size !== face.elements.length)
        ctx.addIssue({ code: "custom", message: "Hay elementos repetidos." })
      for (const e of face.elements) {
        if (e.kind !== "areaDecoration" && (e.width < 2 || e.height < 2))
          ctx.addIssue({ code: "custom", message: "El elemento es demasiado pequeño." })
        if ((e.photoCorners || e.photoForeground) && e.kind !== "photo")
          ctx.addIssue({ code: "custom", message: "El marco del retrato requiere un cuadro de fotografía." })
        if (e.areaMask && e.kind !== "areaDecoration")
          ctx.addIssue({ code: "custom", message: "La máscara de color debe estar en una franja de área." })
        if (e.areaStyle && e.kind !== "areaDecoration" && !(e.kind === "field" && e.fieldId === "area"))
          ctx.addIssue({ code: "custom", message: "El color dinámico debe estar asociado al área." })
        if (e.x + e.width > 100.01 || e.y + e.height > 100.01)
          ctx.addIssue({ code: "custom", message: "Un elemento está fuera de la credencial." })
        if (
          e.kind === "field" &&
          !generatedFieldIds.some((id) => id === e.fieldId) &&
          !doc.fields.some((f) => f.id === e.fieldId && f.enabled)
        )
          ctx.addIssue({
            code: "custom",
            message: "Un texto utiliza un dato que ya no está en el formulario.",
          })
      }
    }
  })
export type DesignDocument = z.infer<typeof designSchema>
export const saveDesignSchema = z.object({
  name: z.string().trim().min(1).max(120),
  document: designSchema,
  expectedActiveId: z.number().int().positive().nullable(),
})
export const customValuesSchema = z
  .record(id, z.string().max(2500))
  .refine((v) => Object.keys(v).length <= 100, "Demasiados datos adicionales.")
