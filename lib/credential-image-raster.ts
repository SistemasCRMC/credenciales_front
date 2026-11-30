export interface ImageRect {
  x: number
  y: number
  width: number
  height: number
}
export interface ImageSource {
  url: string
  width: number
  height: number
  autoCrop: ImageRect
}

type RGB = [number, number, number]
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (!context) throw new Error("El navegador no pudo preparar la imagen.")
  return { canvas, context }
}

export function boundRect(rect: ImageRect, width: number, height: number): ImageRect {
  const x = clamp(Math.round(rect.x), 0, width - 1)
  const y = clamp(Math.round(rect.y), 0, height - 1)
  return { x, y, width: clamp(Math.round(rect.width), 1, width - x), height: clamp(Math.round(rect.height), 1, height - y) }
}

export async function readImageSource(file: File): Promise<ImageSource> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error("Elige una imagen PNG, JPG o WebP.")
  if (file.size > 15 * 1024 * 1024) throw new Error("La imagen debe pesar menos de 15 MB.")
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    if (Math.min(width, height) < 20) throw new Error("La imagen es demasiado pequeña para reconocer la credencial.")
    const { canvas, context } = makeCanvas(width, height)
    context.fillStyle = "white"
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    return { url: canvas.toDataURL(), width, height, autoCrop: detectCardEdges(canvas) }
  } finally {
    bitmap.close()
  }
}

export function detectCardEdges(image: HTMLCanvasElement): ImageRect {
  const scale = Math.min(1, 300 / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const { context } = makeCanvas(width, height)
  context.drawImage(image, 0, 0, width, height)
  const pixels = context.getImageData(0, 0, width, height)
  const edges = (vertical: boolean) => {
    const major = vertical ? width : height
    const minor = vertical ? height : width
    const points = [{ position: 0, strength: 0 }, { position: major, strength: 0 }]
    for (let pos = 2; pos < major - 2; pos++) {
      let hits = 0
      let run = 0
      let longest = 0
      let sharpness = 0
      for (let t = 1; t < minor - 1; t++) {
        const a = vertical ? pixel(pixels, pos - 2, t) : pixel(pixels, t, pos - 2)
        const b = vertical ? pixel(pixels, pos + 2, t) : pixel(pixels, t, pos + 2)
        if (colorDistance(a, b) > 14) {
          const before = vertical ? pixel(pixels, pos - 1, t) : pixel(pixels, t, pos - 1)
          const after = vertical ? pixel(pixels, pos, t) : pixel(pixels, t, pos)
          sharpness += Math.min(1, colorDistance(before, after) / 90)
          hits++
          longest = Math.max(longest, ++run)
        } else run = 0
      }
      if (hits >= minor * 0.31 && longest >= minor * 0.19)
        points.push({ position: pos, strength: (hits + longest + sharpness) / (3 * minor) })
    }
    const thin = points.slice(2).sort((a, b) => b.strength - a.strength).reduce<typeof points>((selected, point) => {
      if (selected.length < 14 && selected.every((item) => Math.abs(item.position - point.position) > 4))
        selected.push(point)
      return selected
    }, [])
    return [...points.slice(0, 2), ...thin]
  }
  const xs = edges(true)
  const ys = edges(false)
  const aspect = 86 / 54
  const ratioError = (w: number, h: number) => Math.abs(Math.log(Math.max(w / h, h / w) / aspect))
  let best: ImageRect = { x: 0, y: 0, width, height }
  let score = -0.95 * ratioError(width, height) + 0.09
  for (const left of xs) for (const right of xs) {
    const w = right.position - left.position
    if (w < width * 0.35) continue
    for (const top of ys) for (const bottom of ys) {
      const h = bottom.position - top.position
      if (h < height * 0.35 || ratioError(w, h) > 0.16) continue
      const sides = [left, right, top, bottom].filter((edge) => edge.strength)
      if (sides.length < 2) continue
      const area = (w * h) / (width * height)
      const next = sides.reduce((sum, edge) => sum + edge.strength, 0) / 4
        - 0.95 * ratioError(w, h) - 0.32 * (1 - area)
      if (next > score) {
        score = next
        best = { x: left.position, y: top.position, width: w, height: h }
      }
    }
  }
  return boundRect({
    x: best.x / scale, y: best.y / scale, width: best.width / scale, height: best.height / scale,
  }, image.width, image.height)
}

export async function cropImage(source: ImageSource, crop: ImageRect) {
  const image = new Image()
  image.src = source.url
  await image.decode()
  const { canvas, context } = makeCanvas(crop.width, crop.height)
  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height)
  return { canvas, context }
}

export function canvasPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => value ? resolve(value) : reject(new Error("No se pudo preparar el PNG.")), "image/png")
  })
}

export function encodeBackground(canvas: HTMLCanvasElement) {
  for (const [format, quality] of [["image/png", 1], ["image/jpeg", 0.9], ["image/jpeg", 0.75]] as const) {
    const url = canvas.toDataURL(format, quality)
    if (url.length <= 2_000_000) return url
  }
  throw new Error("La imagen procesada es demasiado pesada. Usa una de menor resolución.")
}

export function pixel(image: ImageData, x: number, y: number): RGB {
  const i = (clamp(Math.round(y), 0, image.height - 1) * image.width + clamp(Math.round(x), 0, image.width - 1)) * 4
  return [image.data[i], image.data[i + 1], image.data[i + 2]]
}

export const colorDistance = (a: RGB, b: RGB) => Math.max(...a.map((value, i) => Math.abs(value - b[i])))
export const isAccent = (value: RGB) => saturation(value) >= 26 || (Math.min(...value) >= 85 && Math.max(...value) <= 205)
export const hexColor = (rgb: RGB) => "#" + rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("")
const saturation = (value: RGB) => Math.max(...value) - Math.min(...value)

function mostCommon(values: RGB[]) {
  const counts = new Map<number, { value: RGB; count: number }>()
  for (const value of values) {
    const key = (value[0] >> 5) * 64 + (value[1] >> 5) * 8 + (value[2] >> 5)
    const entry = counts.get(key)
    if (entry) entry.count++
    else counts.set(key, { value, count: 1 })
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0]?.value || [255, 255, 255] as RGB
}

function edgeSamples(image: ImageData, rect: ImageRect, pad: number) {
  const samples: RGB[] = []
  const step = Math.max(1, Math.floor(Math.min(rect.width, rect.height) / 12))
  for (let x = rect.x; x < rect.x + rect.width; x += step) {
    if (rect.y >= pad) samples.push(pixel(image, x, rect.y - pad))
    if (rect.y + rect.height + pad <= image.height) samples.push(pixel(image, x, rect.y + rect.height + pad - 1))
  }
  for (let y = rect.y; y < rect.y + rect.height; y += step) {
    if (rect.x >= pad) samples.push(pixel(image, rect.x - pad, y))
    if (rect.x + rect.width + pad <= image.width) samples.push(pixel(image, rect.x + rect.width + pad - 1, y))
  }
  return samples
}

export function textAppearance(image: ImageData, rect: ImageRect) {
  const background = mostCommon(edgeSamples(image, rect, 2))
  const samples: RGB[] = []
  let ink = 0
  for (let y = rect.y; y < rect.y + rect.height; y++) for (let x = rect.x; x < rect.x + rect.width; x++) {
    const value = pixel(image, x, y)
    if (colorDistance(value, background) > 72) {
      ink++
      samples.push(value)
    }
  }
  const foreground = samples.length ? mostCommon(samples) : (Math.max(...background) > 170 ? [24, 24, 24] : [255, 255, 255]) as RGB
  return { foreground, density: ink / Math.max(1, rect.width * rect.height) }
}

export function eraseRect(image: ImageData, input: ImageRect, wholeRegion = false) {
  const pad = wholeRegion ? 1 : Math.max(2, Math.round(input.height * 0.09))
  const rect = boundRect({
    x: Math.max(0, input.x - pad), y: Math.max(0, input.y - pad),
    width: input.width + pad * 2, height: input.height + pad * 2,
  }, image.width, image.height)
  const background = mostCommon(edgeSamples(image, rect, 2))
  for (let y = rect.y; y < rect.y + rect.height; y++) {
    const xEnd = rect.x + rect.width
    const left = rect.x > 0 ? pixel(image, rect.x - 1, y) : background
    const right = xEnd < image.width ? pixel(image, xEnd, y) : background
    const sameRow = !wholeRegion && colorDistance(left, right) < 28
    for (let x = rect.x; x < xEnd; x++) {
      const ratio = (x - rect.x) / rect.width
      const replacement = sameRow ? left.map((value, i) => Math.round(value * (1 - ratio) + right[i] * ratio)) : background
      image.data.set(replacement, (y * image.width + x) * 4)
    }
  }
}

export function extractAreaDecoration(image: ImageData, anchor: ImageRect, label: ImageRect) {
  const { width, height } = image
  const candidates = edgeSamples(image, label, 2).filter(isAccent)
  const colors = [mostCommon(candidates)]
  const xCenter = label.x + label.width / 2
  for (const dy of [-1.2, 1.2, -0.65, 0.65]) {
    const y = label.y + label.height / 2 + label.height * dy
    for (const dx of [-0.32, 0, 0.32]) colors.push(pixel(image, xCenter + label.width * dx, y))
  }
  const tested = new Set<string>()
  const searchTop = Math.max(0, Math.floor(anchor.y - Math.max(16, anchor.height * 2.5, height * 0.085)))
  const searchBottom = Math.min(height, Math.ceil(anchor.y + anchor.height + Math.max(16, anchor.height * 2.5, height * 0.085)))
  const horizontalPad = Math.max(label.width * 0.7, width * 0.045)
  const minSeed = Math.max(0, Math.floor(label.x - horizontalPad))
  const maxSeed = Math.min(width, Math.ceil(label.x + label.width + horizontalPad))
  const bandArea = width * (searchBottom - searchTop)
  for (const color of colors) {
    const key = hexColor(color)
    if (!isAccent(color) || tested.has(key)) continue
    tested.add(key)
    const visited = new Uint8Array(bandArea)
    const queue = new Int32Array(bandArea)
    const parts: { rect: ImageRect; indices: Int32Array }[] = []
    const matches = (x: number, y: number) => colorDistance(pixel(image, x, y), color) <= 23
    for (let sy = Math.max(searchTop, Math.floor(label.y - label.height)); sy < Math.min(searchBottom, label.y + label.height * 2); sy += 3) {
      for (let sx = minSeed; sx < maxSeed; sx += 3) {
        const seed = (sy - searchTop) * width + sx
        if (visited[seed] || !matches(sx, sy)) continue
        let count = 0
        let head = 0
        let left = width, right = 0, top = height, bottom = 0
        const push = (x: number, y: number) => {
          const index = (y - searchTop) * width + x
          if (!visited[index] && matches(x, y)) {
            visited[index] = 1
            queue[count++] = index
          }
        }
        push(sx, sy)
        while (head < count) {
          const i = queue[head++]
          const x = i % width, y = Math.floor(i / width) + searchTop
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
          if (x > 0) push(x - 1, y)
          if (x + 1 < width) push(x + 1, y)
          if (y > searchTop) push(x, y - 1)
          if (y + 1 < searchBottom) push(x, y + 1)
        }
        const rect = { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
        const touchesSearchEdge = (top === searchTop && top > 0) || (bottom === searchBottom - 1 && bottom < height - 1)
        const overlapsLabel = right >= label.x && left <= label.x + label.width
        if (touchesSearchEdge || !overlapsLabel || rect.height < Math.max(3, height * 0.01)
          || rect.width < label.width * 0.75 || count < Math.max(65, width * height * 0.0006)) continue
        parts.push({ rect, indices: queue.slice(0, count) })
      }
    }
    if (!parts.length) continue
    const distanceToLabel = ({ rect }: (typeof parts)[number]) => Math.max(
      0, anchor.y - (rect.y + rect.height), rect.y - (anchor.y + anchor.height),
    )
    parts.sort((a, b) => distanceToLabel(a) - distanceToLabel(b) || b.indices.length - a.indices.length)
    const primary = parts[0]
    if (distanceToLabel(primary) > label.height) continue
    const connectedToArea = parts.filter((part) => distanceToLabel(part) <= label.height * 0.85 &&
      part.rect.x < primary.rect.x + primary.rect.width && part.rect.x + part.rect.width > primary.rect.x)
    const selected = connectedToArea.includes(primary) ? connectedToArea : [primary, ...connectedToArea]
    const x = Math.min(...selected.map(({ rect }) => rect.x))
    const y = Math.min(...selected.map(({ rect }) => rect.y))
    const right = Math.max(...selected.map(({ rect }) => rect.x + rect.width))
    const bottom = Math.max(...selected.map(({ rect }) => rect.y + rect.height))
    const rect = { x, y, width: right - x, height: bottom - y }
    const { canvas, context } = makeCanvas(rect.width, rect.height)
    const mask = context.createImageData(rect.width, rect.height)
    for (const part of selected) for (const index of part.indices) {
      const px = index % width, py = Math.floor(index / width) + searchTop
      mask.data.set([255, 255, 255, 255], ((py - y) * rect.width + px - x) * 4)
    }
    const refined = refineAreaArtwork(image, rect, mask, color)
    if (refined) return refined
    context.putImageData(mask, 0, 0)
    let url = canvas.toDataURL("image/png")
    if (url.length > 300_000) url = canvas.toDataURL("image/webp", 0.9)
    if (url.length > 300_000 || url === "data:,") continue
    const background = mostCommon(edgeSamples(image, rect, 3).filter((sample) => colorDistance(sample, color) > 30))
    for (const part of selected) for (const index of part.indices)
      image.data.set(background, (searchTop * width + index) * 4)
    return { rect, url, color: key }
  }
  return null
}

// A soft outline shares a hue with its strongest pixel but varies in opacity across the paper.
export function extractFadedAreaDecoration(image: ImageData, label: ImageRect) {
  const { width, height } = image
  const x0 = Math.max(0, label.x - Math.round(label.height * 2))
  const x1 = Math.min(width, label.x + label.width + Math.round(Math.max(label.width * 2, width * .25)))
  const y0 = Math.max(0, label.y - Math.round(label.height * .65))
  const y1 = Math.min(height, label.y + label.height + Math.round(label.height * .95))
  const regionWidth = x1 - x0
  const regionHeight = y1 - y0
  if (regionWidth < 4 || regionHeight < 4) return null
  const backgrounds = Array.from({ length: regionWidth }, (_, index) =>
    mostCommon([-4, -7, -10, -13].map((offset) => pixel(image, x0 + index, y0 + offset))),
  )
  const insideLabel = (x: number, y: number) =>
    x >= label.x - 3 && x <= label.x + label.width + 3 && y >= label.y - 3 && y <= label.y + label.height + 3
  let seed: { x: number; y: number; color: RGB } | undefined
  let highestChroma = 36
  for (let y = y0; y < y1; y++) for (let x = x0; x < label.x - 4; x++) {
    const color = pixel(image, x, y)
    const chroma = saturation(color)
    if (chroma <= highestChroma || Math.min(...color) < 28 || Math.max(...color) < 118) continue
    seed = { x, y, color }
    highestChroma = chroma
  }
  if (!seed) return null

  const color = seed.color
  const alpha = new Uint8Array(regionWidth * regionHeight)
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (insideLabel(x, y)) continue
    const background = backgrounds[x - x0]
    if (Math.min(...background) < 188) continue
    const sample = pixel(image, x, y)
    const delta = background.map((channel, index) => color[index] - channel)
    const strength = delta.reduce((sum, value) => sum + value * value, 0)
    const fraction = delta.reduce((sum, value, index) => sum + value * (sample[index] - background[index]), 0) / strength
    if (fraction < .048 || fraction > 1.18) continue
    const residual = Math.max(...delta.map((value, index) => Math.abs(background[index] + value * fraction - sample[index])))
    if (residual <= 17) alpha[(y - y0) * regionWidth + x - x0] = Math.round(Math.min(1, fraction) * 255)
  }

  const queue = new Int32Array(alpha.length)
  const visited = new Uint8Array(alpha.length)
  let count = 0
  const push = (x: number, y: number) => {
    const index = y * regionWidth + x
    if (!alpha[index] || visited[index]) return
    visited[index] = 1
    queue[count++] = index
  }
  push(seed.x - x0, seed.y - y0)
  let left = regionWidth, right = 0, top = regionHeight, bottom = 0, faded = 0
  for (let head = 0; head < count; head++) {
    const index = queue[head]
    const x = index % regionWidth, y = Math.floor(index / regionWidth)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
    if (alpha[index] < 160) faded++
    if (x > 0) push(x - 1, y)
    if (x + 1 < regionWidth) push(x + 1, y)
    if (y > 0) push(x, y - 1)
    if (y + 1 < regionHeight) push(x, y + 1)
  }
  // A faded frame extends alongside the caption. Solid bands use the regular component detector.
  if (count < label.width || faded < count * .28 || right - left < label.width * 1.2
    || bottom - top < label.height || right + x0 <= label.x + label.width || left + x0 >= label.x) return null

  const rect = { x: left + x0, y: top + y0, width: right - left + 1, height: bottom - top + 1 }
  const { canvas, context } = makeCanvas(rect.width, rect.height)
  const mask = context.createImageData(rect.width, rect.height)
  for (let i = 0; i < count; i++) {
    const index = queue[i]
    const x = index % regionWidth, y = Math.floor(index / regionWidth)
    mask.data.set([255, 255, 255, alpha[index]], ((y - top) * rect.width + x - left) * 4)
  }
  const refined = refineAreaArtwork(image, rect, mask, color)
  if (refined) return refined
  context.putImageData(mask, 0, 0)
  const url = canvas.toDataURL("image/png")
  if (url.length > 300_000 || url === "data:,") return null
  for (let i = 0; i < count; i++) {
    const index = queue[i]
    const x = index % regionWidth, y = Math.floor(index / regionWidth)
    image.data.set(backgrounds[x], ((y + y0) * width + x + x0) * 4)
  }
  return { rect, url, color: hexColor(color) }
}

export function refineAreaArtwork(image: ImageData, initial: ImageRect, mask: ImageData, color: RGB) {
  const pad = Math.max(3, Math.min(12, Math.round(initial.height * .105)))
  const x = Math.max(0, initial.x - pad)
  const y = Math.max(0, initial.y - pad)
  const width = Math.min(image.width, initial.x + initial.width + pad) - x
  const height = Math.min(image.height, initial.y + initial.height + pad) - y
  const canvas = makeCanvas(width, height)
  const output = canvas.context.createImageData(width, height)
  const distance = new Uint8Array(width * height).fill(255)
  const neighbors = [1, -1, width, -width]
  const queue = new Int32Array(distance.length)
  let end = 0
  for (let row = 0; row < mask.height; row++) for (let col = 0; col < mask.width; col++) {
    const opacity = mask.data[(row * mask.width + col) * 4 + 3]
    if (!opacity) continue
    const index = (row + initial.y - y) * width + col + initial.x - x
    output.data.set([255, 255, 255, opacity], index * 4)
    distance[index] = 0
    queue[end++] = index
  }
  if (!end) return null
  for (let head = 0; head < end; head++) {
    const index = queue[head]
    if (distance[index] >= pad) continue
    for (const step of neighbors) {
      const next = index + step
      if (next < 0 || next >= distance.length || distance[next] !== 255) continue
      if ((step === 1 && index % width === width - 1) || (step === -1 && index % width === 0)) continue
      distance[next] = distance[index] + 1
      queue[end++] = next
    }
  }
  const above = y >= 3
  const below = y + height + 2 < image.height
  if (!above && !below) return null
  const samplePaper = (column: number, row: number, direction: number) =>
    mostCommon([-2, 0, 2].flatMap((dx) => [1, 3, 5].map((dy) => pixel(image, column + dx, row + dy * direction))))
  const paper = Array.from({ length: width }, (_, column) => {
    const upper = above ? samplePaper(x + column, y, -1) : undefined
    const lower = below ? samplePaper(x + column, y + height - 1, 1) : undefined
    return [upper || lower!, lower || upper!] as const
  })
  const mean = (rgb: RGB) => (rgb[0] + rgb[1] + rgb[2]) / 3
  const edits: { index: number; background: RGB }[] = []
  let left = width, right = 0, topRow = height, bottomRow = 0
  for (let i = 0; i < end; i++) {
    const index = queue[i]
    const col = index % width
    const row = Math.floor(index / width)
    const ratio = (row + 1) / (height + 1)
    const [top, bottom] = paper[col]
    const background = top.map((value, channel) => Math.round(value * (1 - ratio) + bottom[channel] * ratio)) as RGB
    const sample = pixel(image, x + col, y + row)
    let opacity = output.data[index * 4 + 3]
    const tint = color.map((value, channel) => value - background[channel]) as RGB
    const shift = sample.map((value, channel) => value - background[channel]) as RGB
    const tintMean = mean(tint)
    const shiftMean = mean(shift)
    const chroma = tint.map((value) => value - tintMean)
    const chromaPower = chroma.reduce((sum, value) => sum + value * value, 0)
    const amount = chroma.reduce((sum, value, channel) => sum + value * (shift[channel] - shiftMean), 0) / Math.max(1, chromaPower)
    const residual = Math.max(...chroma.map((value, channel) => Math.abs(shift[channel] - shiftMean - value * amount)))
    const closeTint = amount >= .065 && amount <= 1.45 && residual < Math.max(7, saturation(color) * amount * .27)
      && mean(sample) >= Math.min(mean(color), mean(background)) - 23
    if (!opacity && closeTint) {
      opacity = Math.round(Math.min(1, amount) * 255)
      output.data.set([255, 255, 255, opacity], index * 4)
    }
    if (opacity) {
      left = Math.min(left, col)
      right = Math.max(right, col)
      topRow = Math.min(topRow, row)
      bottomRow = Math.max(bottomRow, row)
    }
    const lightHalo = Math.min(...sample) > 174 && colorDistance(sample, background) <= 42
    if (opacity || lightHalo) edits.push({ index: ((y + row) * image.width + x + col) * 4, background })
  }
  const rect = { x: x + left, y: y + topRow, width: right - left + 1, height: bottomRow - topRow + 1 }
  canvas.canvas.width = rect.width
  canvas.canvas.height = rect.height
  canvas.context.putImageData(output, -left, -topRow)
  const url = canvas.canvas.toDataURL("image/png")
  if (url.length > 300_000 || url === "data:,") return null
  for (const edit of edits) image.data.set(edit.background, edit.index)
  return { rect, url, color: hexColor(color) }
}

// Find the bottom edge of the printed caption immediately before a dynamic value.
export function detectAreaCaptionBaseline(image: ImageData, field: ImageRect) {
  const left = Math.max(0, Math.round(field.x - field.height * 2.4))
  const right = field.x - 2
  const top = Math.max(0, Math.round(field.y - field.height * .18))
  const bottom = Math.min(image.height, Math.round(field.y + field.height * .8))
  const rows: number[] = []
  for (let y = top; y < bottom; y++) {
    let ink = 0
    for (let x = left; x < right; x++) if (Math.max(...pixel(image, x, y)) < 150) ink++
    rows.push(ink)
  }
  const peak = Math.max(0, ...rows)
  if (peak < 5 || peak > (right - left) * .77) return undefined
  let bestSize = 0
  let baseline: number | undefined
  let marks = 0
  for (let i = 0; i < rows.length; i++) {
    if (rows[i] >= Math.max(4, peak * .24)) {
      marks += rows[i]
      if (marks > bestSize) {
        bestSize = marks
        baseline = top + i + 1
      }
    } else marks = 0
  }
  return bestSize >= peak * 3 ? baseline : undefined
}

// Fit each arc against the raster edge independently so printed art meets the corner.
export function detectCardCornerRadii(image: ImageData): [number, number, number, number] {
  const { width, height } = image
  const shortSide = Math.min(width, height)
  const step = Math.max(1, Math.round(shortSide / 375))
  const probe = Math.max(2, Math.round(shortSide * .004))
  const radiusAt = (fromRight: boolean, fromBottom: boolean) => {
    const sample = (x: number, y: number) => pixel(image, fromRight ? width - 1 - x : x, fromBottom ? height - 1 - y : y)
    let score = 0
    let radius = 0
    for (let candidate = Math.max(6, Math.round(shortSide * .025)); candidate <= shortSide * .105; candidate++) {
      const contrast: number[] = []
      for (let t = Math.max(3, Math.round(candidate * .1)); t < candidate * .75; t += step) {
        const edge = Math.round(candidate - Math.sqrt(candidate * candidate - (candidate - t) ** 2))
        if (edge < probe) continue
        contrast.push(
          colorDistance(sample(edge + probe, t), sample(edge - probe, t)),
          colorDistance(sample(t, edge + probe), sample(t, edge - probe)),
        )
      }
      if (contrast.length < 6) continue
      contrast.sort((a, b) => a - b)
      const median = contrast[Math.floor(contrast.length / 2)]
      const coverage = contrast.filter((value) => value > 13).length / contrast.length
      const strength = median * coverage
      if (coverage >= .68 && strength > score) {
        score = strength
        radius = candidate
      }
    }
    return score >= 12 ? (radius + probe) * 100 / shortSide : 0
  }
  return [radiusAt(false, false), radiusAt(true, false), radiusAt(true, true), radiusAt(false, true)]
}

export function extractPhotoForeground(image: ImageData, opening: ImageRect) {
  const { width, height, data } = image
  const margin = Math.max(4, Math.round(Math.min(opening.width, opening.height) * .07))
  const x = Math.max(0, opening.x - margin)
  const y = Math.max(0, opening.y - margin)
  const w = Math.min(width, opening.x + opening.width + margin) - x
  const h = Math.min(height, opening.y + opening.height + margin) - y
  const midX = Math.floor(opening.x + opening.width / 2) - x
  const midY = Math.floor(opening.y + opening.height / 2) - y
  const sourceOffset = (col: number, row: number) => ((y + row) * width + x + col) * 4
  const paper = pixel(image, x + midX, y + midY)
  if (Math.min(...paper) < 225 || saturation(paper) > 20) return
  const threshold = Math.min(...paper) - 18

  // Trace the light opening, stopping at the original frame and any artwork below it.
  const inside = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  let count = 0
  function visit(col: number, row: number) {
    const pos = row * w + col
    if (inside[pos]) return
    const i = sourceOffset(col, row)
    if (Math.min(data[i], data[i + 1], data[i + 2]) < threshold) return
    inside[pos] = 1
    queue[count++] = pos
  }

  visit(midX, midY)
  let left = midX, right = midX, top = midY, bottom = midY
  for (let head = 0; head < count; head++) {
    const col = queue[head] % w
    const row = Math.floor(queue[head] / w)
    if (col <= 1 || row <= 1 || col >= w - 2 || row >= h - 2) return
    left = Math.min(left, col)
    right = Math.max(right, col)
    top = Math.min(top, row)
    bottom = Math.max(bottom, row)
    visit(col - 1, row)
    visit(col + 1, row)
    visit(col, row - 1)
    visit(col, row + 1)
  }
  if (count < opening.width * opening.height * .8 || count > opening.width * opening.height * 1.15) return

  const padding = 3
  const rect = boundRect({
    x: x + left - padding, y: y + top - padding,
    width: right - left + padding * 2 + 1, height: bottom - top + padding * 2 + 1,
  }, width, height)
  const { canvas, context } = makeCanvas(rect.width, rect.height)
  const layer = context.createImageData(rect.width, rect.height)
  for (let row = 0; row < rect.height; row++) {
    for (let col = 0; col < rect.width; col++) {
      const localX = rect.x - x + col
      const localY = rect.y - y + row
      const i = sourceOffset(localX, localY)
      const target = (row * rect.width + col) * 4
      const aperture = inside[localY * w + localX]
      let touchesOpening = false
      let pigment = i
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const neighborX = localX + dx
          const neighborY = localY + dy
          if (neighborX < 0 || neighborY < 0 || neighborX >= w || neighborY >= h) continue
          if (inside[neighborY * w + neighborX]) {
            touchesOpening = true
          } else {
            const neighbor = sourceOffset(neighborX, neighborY)
            if (data[neighbor + 1] < data[pigment + 1]) pigment = neighbor
          }
        }
      }
      if (aperture && pigment === i) continue
      // Replace the light fringe on anti-aliased artwork with partial opacity.
      const contrast = paper[1] - data[pigment + 1]
      const alpha = touchesOpening && contrast >= 18
        ? clamp((paper[1] - data[i + 1] - 5) / (contrast - 5), 0, 1)
        : aperture ? 0 : 1
      if (!alpha) continue
      const color = alpha < 1 ? pigment : i
      layer.data.set(data.subarray(color, color + 3), target)
      layer.data[target + 3] = Math.round(alpha * 255)
    }
  }
  context.putImageData(layer, 0, 0)
  const url = canvas.toDataURL()
  if (url.length <= 300_000) return { rect, url }
}
