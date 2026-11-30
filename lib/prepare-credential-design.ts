import { fitImportedArea, type DesignDocument, type DesignVersion } from "@/lib/credential-designs"
import { boundRect, detectAreaCaptionBaseline, detectCardCornerRadii, encodeBackground, extractPhotoForeground, makeCanvas, refineAreaArtwork } from "@/lib/credential-image-raster"

async function readImage(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

async function prepareFace(face: DesignDocument["front"], orientation: DesignDocument["orientation"]) {
  const shouldAlign = (element: DesignDocument["front"]["elements"][number]) =>
    element.kind === "field" && element.fieldId === "area" && element.align === "left" && !element.text && element.areaBaseline === undefined
  // Older saved designs omit the layer. A null layer keeps a manually adjusted slot.
  const shouldTracePhoto = (element: DesignDocument["front"]["elements"][number]) =>
    element.kind === "photo" && element.photoCorners && element.photoForeground === undefined
  const needsAlignment = face.elements.some(shouldAlign)
  const needsPhotoForeground = face.elements.some(shouldTracePhoto)
  if (face.areaMasksClean && !needsAlignment && !needsPhotoForeground && face.cornerRadii) return face
  const elements = face.areaMasksClean ? face.elements : fitImportedArea(face, orientation)
  const decorations = face.areaMasksClean ? [] : elements.filter((element) => element.kind === "areaDecoration" && element.areaMask)
  if (!face.background || (!decorations.length && !needsAlignment && !needsPhotoForeground && face.cornerRadii)) return { ...face, elements, areaMasksClean: true }

  const background = await readImage(face.background)
  const { width, height } = background
  const { canvas, context } = makeCanvas(width, height)
  context.drawImage(background, 0, 0)
  const pixels = context.getImageData(0, 0, width, height)
  const masks = await Promise.all(decorations.map((element) => readImage(element.areaMask!)))
  const repaired = decorations.map((element, index) => {
    const rect = boundRect({
      x: element.x * width / 100, y: element.y * height / 100,
      width: element.width * width / 100, height: element.height * height / 100,
    }, width, height)
    const layer = makeCanvas(rect.width, rect.height)
    layer.context.drawImage(masks[index], 0, 0, rect.width, rect.height)
    const color = [1, 3, 5].map((index) => parseInt(element.color.slice(index, index + 2), 16)) as [number, number, number]
    return { element, repair: refineAreaArtwork(pixels, rect, layer.context.getImageData(0, 0, rect.width, rect.height), color) }
  })
  const hasRepair = repaired.some(({ repair }) => repair)
  if (hasRepair) context.putImageData(pixels, 0, 0)
  return {
    background: hasRepair ? encodeBackground(canvas) : face.background,
    areaMasksClean: repaired.every(({ repair }) => repair),
    cornerRadii: face.cornerRadii ?? detectCardCornerRadii(pixels),
    elements: elements.map((element) => {
      if (shouldAlign(element) || shouldTracePhoto(element)) {
        const rect = boundRect({
          x: element.x * width / 100, y: element.y * height / 100,
          width: element.width * width / 100, height: element.height * height / 100,
        }, width, height)
        if (shouldTracePhoto(element)) {
          const foreground = extractPhotoForeground(pixels, rect)
          if (!foreground) return element
          return {
            ...element, photoForeground: foreground.url,
            x: foreground.rect.x * 100 / width, y: foreground.rect.y * 100 / height,
            width: foreground.rect.width * 100 / width, height: foreground.rect.height * 100 / height,
          }
        }
        const baseline = detectAreaCaptionBaseline(pixels, rect)
        const offset = baseline === undefined ? -1 : baseline * 100 / height - element.y
        return offset >= 0 && offset <= element.height ? { ...element, areaBaseline: offset } : element
      }
      const repair = repaired.find((result) => result.element.id === element.id)?.repair
      if (!repair) return element
      return {
        ...element, x: repair.rect.x / width * 100, y: repair.rect.y / height * 100,
        width: repair.rect.width / width * 100, height: repair.rect.height / height * 100,
        areaMask: repair.url,
      }
    }),
  }
}

export async function prepareCredentialVersion(version: DesignVersion | null): Promise<DesignVersion | null> {
  if (!version?.document.imported) return version
  const { document } = version
  const prepare = (face: DesignDocument["front"]) =>
    prepareFace(face, document.orientation).catch(() => ({ ...face, elements: fitImportedArea(face, document.orientation) }))
  const [front, back] = await Promise.all([prepare(document.front), prepare(document.back)])
  return { ...version, document: { ...document, front, back } }
}
