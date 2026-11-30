import { areaStyles, builtinFieldIds, designSchema, generatedFieldIds, fieldWords, fontFamilies, textCases, type DesignDocument } from "@/lib/credential-design-schema"
import { dimensions, fieldLabels, makeElement, newDesign, type DesignSide } from "@/lib/credential-designs"

function exportedColor(value: string) {
  const channels = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value)?.slice(1)
  return channels ? "#" + channels.map((n) => Number(n).toString(16).padStart(2, "0")).join("")
    : /^#[\da-f]{6}$/i.test(value) ? value : "#1e293b"
}

function readPreviousExport(template: DocumentFragment): DesignDocument {
  const front = template.querySelector<HTMLElement>('[data-design-side="front"]')
  const back = template.querySelector<HTMLElement>('[data-design-side="back"]')
  if (!front || !back) throw new Error("Selecciona un HTML exportado desde el editor de credenciales.")

  const design = newDesign()
  design.orientation = parseFloat(front.style.width) === 240 ? "vertical" : "horizontal"
  const size = dimensions(design.orientation)
  const readFace = (node: HTMLElement, side: DesignSide) => {
    const background = node.querySelector(":scope > img")?.getAttribute("src") || ""
    const elements = Array.from(node.children).flatMap((child) => {
      if (child.tagName !== "DIV") return []
      const element = child as HTMLElement
      const { style, dataset } = element
      const [x, y, width, height] = [style.left, style.top, style.width, style.height].map(parseFloat)
      if (![x, y, width, height].every(Number.isFinite)) return []
      const fieldId = dataset.credentialField
      const areaColor = dataset.areaColor
      const kind = fieldId === "photo" || fieldId === "qr" ? fieldId : fieldId ? "field" : areaColor ? "areaDecoration" : "text"
      if (kind === "field" && fieldId && !design.fields.some((f) => f.id === fieldId) &&
        (fieldId.startsWith("extra_") || builtinFieldIds.includes(fieldId))) {
        const label = fieldLabels[fieldId] || fieldWords(fieldId.replace(/^extra_/, ""))
          .map((word) => word[0].toUpperCase() + word.slice(1)).join(" ")
        design.fields.push({ id: fieldId, label, type: "text", enabled: true, required: false })
      }
      const value = element.querySelector("[data-credential-value]")?.textContent ?? ""
      const text = element.textContent ?? ""
      const fontSize = parseFloat(style.fontSize) * (style.fontSize.endsWith("cqw") ? size.width / 100 : 1)
      return [makeElement(kind, {
        x, y, width, height,
        fieldId: kind === "field" ? fieldId : undefined,
        text: kind === "field" && value ? text.slice(0, -value.length) : kind === "text" || kind === "field" ? text : "",
        fontSize: Number.isFinite(fontSize) ? Math.min(60, Math.max(5, fontSize)) : 14,
        align: style.textAlign === "center" || style.textAlign === "right" ? style.textAlign : "left",
        color: exportedColor(kind === "areaDecoration" && style.backgroundColor ? style.backgroundColor : style.color),
        bold: style.fontWeight === "700" || style.fontWeight === "bold",
        fontFamily: fontFamilies.find((font) => style.fontFamily.replace(/["']/g, "").split(",")[0] === font),
        textCase: textCases.find((mode) => mode === dataset.credentialCase),
        roundPhoto: kind === "photo" && style.borderRadius === "50%" ? true : undefined,
        photoForeground: kind === "photo" ? element.querySelector("[data-photo-foreground]")?.getAttribute("src") ?? undefined : undefined,
        areaStyle: areaStyles.find((mode) => mode === areaColor),
        areaMask: style.maskImage.match(/url\(["']?(data:image\/(?:png|webp);base64,[\w+/=]+)["']?\)/)?.[1],
      })]
    })
    design[side] = { background, elements }
  }

  readFace(front, "front")
  readFace(back, "back")
  if ([...design.front.elements, ...design.back.elements].some((e) =>
    e.kind === "field" && e.fieldId && !generatedFieldIds.some((id) => id === e.fieldId) &&
    !design.fields.some((field) => field.id === e.fieldId))) {
    throw new Error("El HTML contiene campos que este editor no reconoce.")
  }
  design.imported = Boolean(design.front.background || design.back.background)
  return design
}

export async function importCredentialHtml(file: File): Promise<DesignDocument> {
  if (file.size > 12_000_000) throw new Error("El archivo HTML debe pesar menos de 12 MB.")
  // A detached template keeps scripts and resource URLs inert. Only the validated design is rendered.
  const template = document.createElement("template")
  template.innerHTML = await file.text()
  const embedded = template.content.querySelector('script#credential-design-data[type="application/json"]')
  const data = embedded ? JSON.parse(embedded.textContent ?? "") : readPreviousExport(template.content)
  const parsed = designSchema.safeParse(data)
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "El HTML no contiene un diseño editable válido.")
  return parsed.data
}
