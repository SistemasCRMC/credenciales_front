import type { DesignDocument } from "@/lib/credential-designs"
import { makeCanvas } from "@/lib/credential-image-raster"

export async function preparePrintMasks(face: DesignDocument["front"], areaColor: string) {
  const accent = /^#[a-f0-9]{6}$/i.test(areaColor) ? areaColor : undefined
  const layers = await Promise.all(face.elements.filter((element) => element.visible && element.areaMask).map(async (element) => {
    const mask = new Image()
    mask.src = element.areaMask!
    await mask.decode()
    const { canvas, context } = makeCanvas(mask.naturalWidth, mask.naturalHeight)
    context.drawImage(mask, 0, 0)
    context.globalCompositeOperation = "source-in"
    context.fillStyle = accent || element.color
    context.fillRect(0, 0, canvas.width, canvas.height)
    return [element.id, canvas.toDataURL("image/png")] as const
  }))
  return new Map(layers)
}
