import axios from "axios"
import { extraFieldId, fieldWords, fontFamilies, generatedFieldIds } from "@/lib/credential-design-schema"
import {
  API_URL, designHeaders, designFontStack, dimensions, fitImportedArea, fieldLabels, makeElement,
  type DesignDocument, type DesignElement, type DesignField,
} from "@/lib/credential-designs"
import {
  boundRect, canvasPng, cropImage, encodeBackground, eraseRect, extractAreaDecoration, extractFadedAreaDecoration, extractPhotoForeground, makeCanvas,
  colorDistance, detectCardCornerRadii, hexColor, pixel, textAppearance, type ImageRect, type ImageSource,
} from "@/lib/credential-image-raster"

interface Word extends ImageRect {
  text: string
  line: number
  confidence: number
  bold?: boolean
  mono?: boolean
  serif?: boolean
}
interface DetectedImage extends ImageRect {
  kind: "photo" | "qr"
  round?: boolean
  empty?: boolean
  topRadius?: number
  bottomRadius?: number
  whiteFrame?: boolean
}
interface TextLine {
  words: Word[]
  text: string
  rect: ImageRect
}
export type RegisteredField = Pick<DesignField, "id" | "label" | "type">

const aliases: Record<string, string[]> = {
  name: ["nombre", "nombre completo", "nombre del titular", "nombre del voluntario", "nombres y apellidos", "titular", "colaborador"],
  photo: ["foto", "fotografia", "imagen del titular"],
  area: ["area", "area de adscripcion", "departamento", "adscripcion", "coordinacion"],
  verificationFolio: ["folio de verificacion"],
  credentialId: ["id", "id de credencial", "numero de credencial", "no credencial", "folio", "folio de credencial", "credencial no"],
  vigencia: ["vigencia", "vigente hasta", "valido hasta", "vencimiento", "expira", "fecha de vencimiento"],
  position: ["cargo", "puesto", "funcion"],
  delegation: ["delegacion", "sede"],
  emergencyContact: ["contacto de emergencia", "en caso de emergencia llamar a", "contacto emergencia", "emergencias"],
  parentesco: ["parentesco", "relacion"],
  telefono: ["telefono", "tel", "tel de emergencia", "telefono de emergencia", "telefono emergencia", "telefono de contacto"],
  tipoSangre: ["tipo de sangre", "tipo sangre", "grupo sanguineo", "tipo sanguineo"],
  alergias: ["alergia", "alergias"],
  curp: ["curp", "nss", "curp o nss", "curp nss"],
  miembroDesde: ["miembro desde", "fecha de ingreso", "incorporacion", "alta"],
  email: ["correo", "correo electronico", "email", "e mail"],
  qr: ["qr", "codigo qr"],
}
const knownAreas = [
  "voluntariado", "administracion", "comunicacion", "instituto universitario", "natacion",
  "capacitacion", "socorros", "damas", "veteranos", "juventud", "servicios medicos",
  "prevencion", "apoyo psicosocial", "migracion",
]
const normalized = (label: string) => fieldWords(label).join(" ")
const right = (rect: ImageRect) => rect.x + rect.width
const bottom = (rect: ImageRect) => rect.y + rect.height
const overlap = (a: ImageRect, b: ImageRect) => a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y

export function existingField(label: string, fields: RegisteredField[]) {
  const key = normalized(label)
  if (!key) return undefined
  const builtin = Object.keys(aliases).find((id) => aliases[id].includes(key))
  if (builtin) return builtin
  const id = extraFieldId(label).toLowerCase()
  return fields.find((field) => normalized(field.label) === key || field.id.toLowerCase() === id)?.id
}

function wordBounds(words: Word[]): ImageRect {
  const x = Math.min(...words.map((word) => word.x))
  const y = Math.min(...words.map((word) => word.y))
  return { x, y, width: Math.max(...words.map(right)) - x, height: Math.max(...words.map(bottom)) - y }
}

function groupLines(words: Word[]): TextLine[] {
  const groups = new Map<number, Word[]>()
  for (const word of words) {
    if (!word.text || word.confidence < 18 || word.width <= 0 || word.height <= 0) continue
    const line = groups.get(word.line) || []
    line.push(word)
    groups.set(word.line, line)
  }
  const lines: TextLine[] = []
  for (const group of groups.values()) {
    let first = 0
    for (let end = 1; end < group.length; end++) {
      if (!/[:：]$/.test(group[end].text)) continue
      const start = [3, 2, 1, 0].map((count) => end - count).find((index) =>
        index > first && existingField(group.slice(index, end + 1).map((word) => word.text).join(" "), []),
      )
      if (start === undefined) continue
      const previous = group[start - 1]
      if (!group.slice(first, start).some((word) => /[:：]$/.test(word.text))
        && group[start].x - right(previous) < group[end].height * 1.5) continue
      const words = group.slice(first, start)
      lines.push({ words, text: words.map((word) => word.text).join(" "), rect: wordBounds(words) })
      first = start
    }
    const words = group.slice(first)
    lines.push({ words, text: words.map((word) => word.text).join(" "), rect: wordBounds(words) })
  }
  return lines.sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)
}

function chooseFont(context: CanvasRenderingContext2D, line: TextLine, bold: boolean, size: number) {
  if (line.words.some((word) => word.mono)) return "Courier New"
  const candidates = line.words.some((word) => word.serif)
    ? fontFamilies.filter((font) => font === "Georgia" || font === "Times New Roman")
    : fontFamilies
  const ranks = candidates.map((font, index) => {
    context.font = `${bold ? "bold " : ""}${size}px ${designFontStack(font)}`
    return {
      font,
      error: line.words.reduce((error, word) =>
        error + Math.abs(context.measureText(word.text).width - word.width), index * size * 0.025),
    }
  })
  return ranks.sort((a, b) => a.error - b.error)[0].font
}

function layout(rect: ImageRect, width: number, height: number, min = 2) {
  const x = Math.min(100 - min, rect.x / width * 100)
  const y = Math.min(100 - min, rect.y / height * 100)
  return {
    x, y, width: Math.max(min, Math.min(100 - x, rect.width / width * 100)),
    height: Math.max(min, Math.min(100 - y, rect.height / height * 100)),
  }
}

function suggestQrPosition(pixels: ImageData, size: ReturnType<typeof dimensions>, elements: DesignElement[]) {
  const { width, height } = pixels
  const side = Math.min(size.width, size.height) * .22
  const qrWidth = Math.round(width * side / size.width)
  const qrHeight = Math.round(height * side / size.height)
  const stepX = Math.max(1, Math.round(width * .025))
  const stepY = Math.max(1, Math.round(height * .025))
  const occupied = elements.map((element) => ({
    x: element.x / 100 * width, y: element.y / 100 * height,
    width: element.width / 100 * width, height: element.height / 100 * height,
  }))
  let best: ImageRect | undefined
  let bestScore = Infinity
  for (let y = stepY; y + qrHeight + stepY <= height; y += stepY) {
    for (let x = stepX; x + qrWidth + stepX <= width; x += stepX) {
      const box = { x, y, width: qrWidth, height: qrHeight }
      if (occupied.some((area) => overlap(area, box))) continue
      const center = pixel(pixels, x + qrWidth / 2, y + qrHeight / 2)
      let ink = 0
      let variation = 0
      for (let row = 0; row <= 10; row++) {
        for (let col = 0; col <= 10; col++) {
          const sample = pixel(pixels, x + col * qrWidth / 10, y + row * qrHeight / 10)
          const distance = colorDistance(center, sample)
          variation += distance
          if (distance > 26) ink++
        }
      }
      if (ink || variation / 121 > 12) continue
      const score = (x / width + qrWidth / width / 2 - .82) ** 2
        + (y / height + qrHeight / height / 2 - .52) ** 2
        + variation / 121 / 250
      if (score < bestScore) {
        best = box
        bestScore = score
      }
    }
  }
  return best ? layout(best, width, height) : undefined
}

function parseLabel(text: string, fields: RegisteredField[]) {
  if (/^(?:lic|dra?|ing)\.?\s/i.test(text)) return null
  if (/^fecha (?:de )?nacim(?:iento)?\b/i.test(text)) {
    const caption = text.match(/^fecha (?:de )?nacim(?:iento)?[.\s]*[:：]?/i)?.[0] || text
    const label = "Fecha de nacimiento"
    return { id: existingField(label, fields) || extraFieldId(label), label, prefix: caption, value: text.slice(caption.length).trim(), type: "date" as const }
  }
  const explicit = text.match(/^([\p{L}][\p{L}\p{M}\p{N} /().-]{0,59}?)\s*[:：]\s*(.*)$/u)
    || text.match(/^([\p{L}][\p{L}\p{M}\p{N} /().-]{0,59}?)\s*(?:_{2,}|\.{3,})\s*$/u)
  if (explicit) {
    const label = explicit[1].trim()
    return {
      id: existingField(label, fields) || extraFieldId(label),
      label, prefix: /[:：]/.test(text) ? `${label}: ` : "", value: explicit[2] || "",
    }
  }
  const id = existingField(text, fields)
  if (id === "delegation") return null
  if (id) return { id, label: text, prefix: "", value: "" }
  const chunks = text.split(/\s+/)
  for (let i = Math.min(chunks.length - 1, 6); i > 0; i--) {
    const label = chunks.slice(0, i).join(" ")
    const field = existingField(label, fields)
    if (!field || ["photo", "qr", "delegation"].includes(field)) continue
    const value = chunks.slice(i).join(" ")
    if (field === "name" && /^de\b/i.test(value)) continue
    return { id: field, label, prefix: `${label} `, value }
  }
  if (knownAreas.includes(normalized(text))) return { id: "area", label: "Área", prefix: "", value: text }
  if (/^[\w.+%-]+@[\w.-]+\.[a-z]{2,}$/i.test(text)) return { id: "email", label: "Correo electrónico", prefix: "", value: text }
  if (/^[A-Z]{4}\d{6}[A-Z]{6}[A-Z0-9]\d$/i.test(text)) return { id: "curp", label: "CURP", prefix: "", value: text }
  return null
}

function suggestedCase(value: string): DesignElement["textCase"] {
  if (!/\p{L}/u.test(value)) return undefined
  if (value === value.toLocaleUpperCase("es-MX")) return "upper"
  if (value === value.toLocaleLowerCase("es-MX")) return "lower"
  if (value.split(/\s+/).every((word) => /^\p{Lu}\p{Ll}+$/u.test(word))) return "title"
  return undefined
}

function withoutLeadingIcon(line: TextLine, fields: RegisteredField[]) {
  if (line.words.length < 2) return line
  const [first, second, ...rest] = line.words
  if (!/^[^\p{L}]*$|^[A-Z]$/u.test(first.text)) return line
  const words = [second, ...rest]
  const text = words.map((word) => word.text).join(" ")
  if (parseLabel(text, fields) && first.x < second.x && (right(first) <= second.x + 2 || first.height > second.height * 1.65))
    return { words, text, rect: wordBounds(words) }
  return line
}

function valueRect(line: TextLine, prefix: string): ImageRect {
  if (!prefix) return line.rect
  const boundary = prefix.trimEnd().length
  let start = 0
  for (let index = 0; index < line.words.length; index++) {
    const word = line.words[index]
    const end = start + word.text.length
    if (boundary <= start) return wordBounds(line.words.slice(index))
    if (boundary < end) {
      const trim = Math.min(word.width - 1, Math.round(word.width * (boundary - start) / word.text.length))
      return wordBounds([{ ...word, x: word.x + trim, width: word.width - trim }, ...line.words.slice(index + 1)])
    }
    start = end + 1
  }
  return line.rect
}

function findNextLine(lines: TextLine[], index: number, id: string, used: Set<TextLine>, fields: RegisteredField[]) {
  const label = lines[index].rect
  const validators: Record<string, RegExp> = {
    vigencia: /^(?:\d{4}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})$/,
    credentialId: /^(?=.*\d)[A-Z0-9-]{2,}$/i,
    telefono: /^\+?[\d ()-]{7,}$/,
    tipoSangre: /^(?:A|B|AB|O|0)\s*[+-]$/i,
  }
  return lines.slice(index + 1).find((line) => {
    const rect = line.rect
    if (used.has(line) || rect.y < bottom(label) || rect.y - bottom(label) > label.height * 1.05) return false
    if (rect.x > right(label) || right(rect) < label.x) return false
    const recognized = parseLabel(line.text, fields)
    return recognized
      ? recognized.id === id && Boolean(recognized.value) && !recognized.prefix
      : validators[id]?.test(line.text)
  })
}

const reverseColumnFields = ["miembroDesde", "emergencyContact", "tipoSangre", "alergias"]
const stackedReverseFields = [...reverseColumnFields, "curp", "telefono"]

function joinReverseCaptions(lines: TextLine[], fields: RegisteredField[]) {
  const continuation = new Set<TextLine>()
  const result = []
  for (const line of lines) {
    if (continuation.has(line)) continue
    const text = normalized(line.text)
    if (text !== "miembro" && text !== "tipo de") {
      result.push(line)
      continue
    }
    const next = lines.find((candidate) => candidate.rect.y >= bottom(line.rect) - 2
      && candidate.rect.y <= bottom(line.rect) + line.rect.height * .65
      && Math.abs(candidate.rect.x - line.rect.x) <= line.rect.height * .45
      && stackedReverseFields.includes(existingField(`${line.text} ${candidate.text}`, fields) || ""))
    if (!next) {
      result.push(line)
      continue
    }
    continuation.add(next)
    const words = [...line.words, ...next.words]
    result.push({ words, text: `${line.text} ${next.text}`, rect: wordBounds(words) })
  }
  return result
}

function reverseValues(lines: TextLine[], caption: TextLine, id: string, fields: RegisteredField[], width: number) {
  const patterns: Record<string, RegExp> = {
    miembroDesde: /^\d{4}$/,
    emergencyContact: /^[\p{L}\p{M}][\p{L}\p{M} .'-]{2,}$/u,
    tipoSangre: /^(?:A|B|AB|O|0)\s*[+-]$/i,
    alergias: /^[\p{L}\p{M}][\p{L}\p{M} /,.-]{1,}$/u,
    curp: /^[A-Z0-9]{11,22}$/i,
    telefono: /^\+?[\d ()-]{7,}$/,
  }
  const test = patterns[id]
  if (!test) return []
  const rightColumn = id === "curp" || id === "telefono"
  const lineHeight = Math.max(...caption.words.map((word) => word.height))
  const candidates = lines.filter((line) => line !== caption && line.rect.y >= bottom(caption.rect) - 2
    && line.rect.y <= bottom(caption.rect) + lineHeight * 2.6
    && (rightColumn ? Math.abs((line.rect.x + line.rect.width/2) - (caption.rect.x + caption.rect.width/2)) < width * .16
      : Math.abs(line.rect.x - caption.rect.x) < lineHeight * .45 && right(line.rect) < width * .52))
    .filter((line) => test.test(line.text)
      && !/^(validar|autenticidad|online|cruz|roja|mexicana|direccion)\b/i.test(line.text)
      && (id === "curp" || !parseLabel(line.text, fields)))
  const [first, second] = candidates
  if (!first || first.rect.y > bottom(caption.rect) + lineHeight * .8) return []
  return id === "emergencyContact" && second && second.rect.y - bottom(first.rect) <= lineHeight * .7
    ? [first, second] : [first]
}

function reverseFieldBox(caption: TextLine, id: string, values: TextLine[], qr: DetectedImage, width: number, height: number, displayWidth: number) {
  const reference = caption.rect
  const letterHeight = Math.max(...caption.words.map((word) => word.height))
  const first = values[0]
  const y = first ? first.rect.y - Math.round(letterHeight * .2) : bottom(reference) + Math.round(letterHeight * .06)
  if (id === "curp") {
    const center = reference.x + reference.width / 2
    const columnWidth = Math.min(width * .43, 2 * Math.min(center - width * .035, width * .965 - center))
    return { box: boundRect({ x: center - columnWidth/2, y, width: columnWidth, height: letterHeight * 1.48 }, width, height),
      align: "center" as const, maxFont: (columnWidth / width) * displayWidth / 12 }
  }
  if (id === "telefono") {
    const phoneY = first ? y : bottom(reference) + Math.max(2, Math.round(letterHeight * .2))
    const phoneWidth = Math.min(reference.width, width * .21)
    return { box: boundRect({ x: reference.x + (reference.width - phoneWidth)/2, y: phoneY, width: phoneWidth,
      height: Math.max(height*.02, qr.y - phoneY) }, width, height), align: "center" as const, maxFont: 5 }
  }
  const laneWidth = Math.min(qr.x - width*.026 - reference.x, width*.42)
  return { box: boundRect({ x: reference.x, y, width: laneWidth,
    height: letterHeight * (id === "emergencyContact" ? 2.95 : 1.47) }, width, height) }
}

export async function importCredentialImage(
  source: ImageSource,
  crop: ImageRect,
  document: DesignDocument,
  side: "front" | "back",
  registered: RegisteredField[],
) {
  const { canvas, context } = await cropImage(source, crop)
  let blob = await canvasPng(canvas)
  let ocrWidth = canvas.width
  let ocrHeight = canvas.height
  if (blob.size > 3_900_000) {
    const scale = Math.sqrt(3_000_000 / blob.size)
    ocrWidth = Math.round(canvas.width * scale)
    ocrHeight = Math.round(canvas.height * scale)
    const resized = makeCanvas(ocrWidth, ocrHeight)
    resized.context.drawImage(canvas, 0, 0, ocrWidth, ocrHeight)
    blob = await canvasPng(resized.canvas)
  }
  const { data } = await axios.post<{ words: Word[]; regions?: DetectedImage[] }>(`${API_URL}/designs/recognize`, blob, {
    headers: { ...designHeaders(), "Content-Type": "image/png" }, timeout: 32_000,
  })
  const toOriginalSize = <T extends ImageRect>(item: T): T => ({
    ...item, x: Math.round(item.x * canvas.width / ocrWidth), y: Math.round(item.y * canvas.height / ocrHeight),
    width: Math.round(item.width * canvas.width / ocrWidth), height: Math.round(item.height * canvas.height / ocrHeight),
  })
  return makeImportedFace(context, data.words.map(toOriginalSize), (data.regions || []).map(toOriginalSize), document, side, registered)
}

export function makeImportedFace(
  context: CanvasRenderingContext2D,
  words: Word[],
  regions: DetectedImage[],
  document: DesignDocument,
  side: "front" | "back",
  registered: RegisteredField[],
) {
  const { canvas } = context
  const { width, height } = canvas
  const other = side === "front" ? "back" : "front"
  const orientation = document[other].background ? document.orientation : width >= height ? "horizontal" : "vertical"
  const size = dimensions(orientation)
  const pixels = context.getImageData(0, 0, width, height)
  const detected: DesignElement[] = []
  const fields = [...document.fields]
  const available = [...fields, ...registered]
  const toErase: ImageRect[] = []
  let area: { anchor: ImageRect; label: ImageRect } | undefined
  const used = new Set<TextLine>()
  const qrPanel = side === "back" ? regions.find((region) => region.kind === "qr" && region.whiteFrame) : undefined
  const filteredLines = groupLines(words)
    .map((line) => withoutLeadingIcon(line, available))
    .filter((line) => !regions.some((region) => !region.empty && overlap(region, line.rect)))
  const lines = qrPanel ? joinReverseCaptions(filteredLines, available) : filteredLines
  const guesses = lines.map((line) => parseLabel(line.text, available))
  const footerTop = qrPanel ? lines.find((line) => normalized(line.text) === "atentamente")?.rect.y ?? height * .82 : height
  const add = (line: TextLine, guess: NonNullable<ReturnType<typeof parseLabel>>, value: string, rect: ImageRect, caption: boolean,
    placement?: ReturnType<typeof reverseFieldBox>) => {
    if (detected.length >= 78 || !guess.id) return false
    const id = guess.id
    const kind = id === "photo" || id === "qr" ? id : "field"
    if (kind === "field" && !generatedFieldIds.some((fieldId) => fieldId === id)) {
      const index = fields.findIndex((field) => field.id === id)
      if (index >= 0) fields[index] = { ...fields[index], enabled: true }
      else {
        if (fields.length >= 60) return false
        const known = registered.find((field) => field.id === id)
        const field = {
          id, label: known?.label || fieldLabels[id] || guess.label,
          type: known?.type || ("type" in guess ? guess.type : undefined) || "text" as const,
          enabled: true, required: false,
        }
        fields.push(field)
        available.push(field)
      }
    }
    const appearance = textAppearance(pixels, caption ? line.rect : rect)
    const bold = line.words.some((word) => word.bold) || appearance.density > 0.30
    const heights = line.words.map((word) => word.height).sort((a, b) => a - b)
    const pixelSize = heights[Math.floor(heights.length / 2)] / 0.74
    const fontFamily = chooseFont(context, line, bold, pixelSize)
    const fontSize = Math.max(5, Math.min(placement?.maxFont ?? 60, pixelSize * size.height / height))
    const x = caption ? right(line.rect) + Math.max(4, Math.round(pixelSize * 0.24)) : rect.x
    const nextField = lines.find((otherLine, index) =>
      otherLine !== line && otherLine.rect.x > x && otherLine.rect.y < bottom(rect)
      && bottom(otherLine.rect) > rect.y && guesses[index]?.id,
    )
    const availableWidth = Math.min(width - x, nextField ? nextField.rect.x - x - 3 : width)
    const desiredWidth = id === "vigencia" && value ? rect.width * 1.21 : Math.max(rect.width * 1.16, width * 0.36)
    const textBox = boundRect({
      x, y: Math.max(0, rect.y - Math.round(pixelSize * 0.25)),
      width: Math.min(desiredWidth, availableWidth), height: pixelSize * 1.35,
    }, width, height)
    const imageSize = Math.min(width, height) * 0.3
    const box = kind === "field" ? placement?.box ?? textBox : boundRect({
      x: rect.x + (rect.width - imageSize) / 2, y: rect.y + (rect.height - imageSize) / 2,
      width: imageSize, height: imageSize,
    }, width, height)
    detected.push(makeElement(kind, {
      ...layout(box, width, height),
      fieldId: kind === "field" ? id : undefined,
      text: "", fontSize, color: hexColor(appearance.foreground), bold, fontFamily, align: placement?.align ?? "left",
      textCase: value ? suggestedCase(value) : undefined,
      areaBaseline: id === "area" && (caption || guess.prefix) && bottom(line.rect) > box.y && bottom(line.rect) <= bottom(box)
        ? (bottom(line.rect) - box.y) * 100 / height : undefined,
    }))
    return true
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const guess = guesses[index]
    if (!guess || used.has(line) || guess.id === "position" || guess.id === "delegation") continue
    if (line.rect.y >= footerTop && guess.id !== "verificationFolio") continue
    if (qrPanel && stackedReverseFields.includes(guess.id) && !guess.value) {
      const values = reverseValues(lines, line, guess.id, available, width).filter((value) => !used.has(value))
      const value = values.map((item) => item.text).join(" ")
      const placement = reverseFieldBox(line, guess.id, values, qrPanel, width, height, size.width)
      if (add(values[0] || line, guess, value, values[0]?.rect || line.rect, !value, placement)) {
        for (const item of values) {
          used.add(item)
          toErase.push(item.rect)
        }
      }
      continue
    }
    if ((guess.id === "photo" || guess.id === "qr") && regions.some((region) => region.kind === guess.id)) continue
    const following = !guess.value ? findNextLine(lines, index, guess.id, used, available) : undefined
    const value = following?.text || guess.value
    const caption = !value && guess.id !== "photo" && guess.id !== "qr"
    const rect = following?.rect || (guess.value ? valueRect(line, guess.prefix) : line.rect)
    if (!add(following || line, guess, value, rect, caption)) continue
    if (following) used.add(following)
    if (value || guess.id === "photo" || guess.id === "qr") toErase.push(rect)
    if (guess.id === "area") area = { anchor: rect, label: line.rect }
  }

  const photo = regions.find((region) => region.kind === "photo")
  if (side === "front" && area && photo && !detected.some((element) => element.fieldId === "name")) {
    const label = area.label
    const y = Math.round(label.y - label.height * 2.15)
    if (y > bottom(photo) + height * .045) {
      const name = lines.find((line, index) => !guesses[index] && line.rect.y >= y - label.height * .55
        && bottom(line.rect) <= label.y - label.height * .35 && line.rect.x < width * .4
        && /^(?:[\p{L}\p{M}'’-]+\s+){1,4}[\p{L}\p{M}'’-]+$/u.test(line.text)
        && !/\b(cruz|roja|mexicana|delegaci[oó]n|humanidad|credencial|mejores)\b/i.test(line.text))
      const box = boundRect({ x: photo.x, y, width: width * .76, height: label.height * 1.35 }, width, height)
      if (name && add(name, { id: "name", label: "Nombre completo", prefix: "", value: name.text }, name.text, name.rect, false)) {
        toErase.push(name.rect)
      } else if (textAppearance(pixels, box).density < .018) {
        detected.push(makeElement("field", {
          ...layout(box, width, height), fieldId: "name", color: "#172844", bold: true,
          fontSize: Math.max(10, Math.round(box.height * size.height / height * .72)),
        }))
      }
    }
  }

  for (const rect of toErase) eraseRect(pixels, rect)
  for (const region of regions.slice(0, 2)) {
    if (!region.empty) {
      if (region.whiteFrame) {
        const inset = Math.round(Math.min(region.width, region.height) * .035)
        for (let y = region.y + inset; y < bottom(region) - inset; y++) {
          const start = (y * width + region.x + inset) * 4
          pixels.data.fill(255, start, (y * width + right(region) - inset) * 4)
        }
      } else {
        eraseRect(pixels, region, true)
      }
    }
    const foreground = region.kind === "photo" && region.empty ? extractPhotoForeground(pixels, region) : undefined
    detected.push(makeElement(region.kind, {
      ...layout(foreground?.rect ?? region, width, height),
      photoForeground: region.kind === "photo" ? foreground?.url ?? null : undefined,
      roundPhoto: region.kind === "photo" && region.round ? true : undefined,
      photoCorners: region.kind === "photo" && region.topRadius !== undefined
        ? { top: region.topRadius, bottom: region.bottomRadius ?? 0 } : undefined,
    }))
  }

  if (area) {
    const decoration = extractFadedAreaDecoration(pixels, area.label) || extractAreaDecoration(pixels, area.anchor, area.label)
    if (decoration) {
      detected.unshift(makeElement("areaDecoration", {
        ...layout(decoration.rect, width, height, 0.1), areaMask: decoration.url, color: decoration.color,
      }))
    }
  }
  if (side === "front" && detected.length && !detected.some((element) => element.kind === "qr")) {
    const prior = document.orientation === orientation && document.front.background
      ? document.front.elements.find((element) => element.kind === "qr")
      : undefined
    const position = prior ? undefined : suggestQrPosition(pixels, size, detected)
    if (prior || position) detected.push(prior || makeElement("qr", position))
  }
  context.putImageData(pixels, 0, 0)
  const face = {
    background: encodeBackground(canvas), elements: detected.slice(0, 80), areaMasksClean: true,
    cornerRadii: detectCardCornerRadii(pixels),
  }
  return {
    document: {
      ...document, orientation, imported: true, fields,
      [side]: { ...face, elements: fitImportedArea(face, orientation) },
    },
    detected: detected.length,
  }
}
