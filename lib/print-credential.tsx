import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { CredentialBack } from "@/components/credential-back"
import { CredentialFront } from "@/components/credential-front"
import { DesignCanvas } from "@/components/design-canvas"
import type { CredentialData } from "@/components/credential-designer"
import { dimensions } from "@/lib/credential-designs"
import { preparePrintMasks } from "@/lib/credential-print-artwork"

async function prepareLegacyImages(containers: HTMLElement[]) {
  const images = containers.flatMap((container) => Array.from(container.querySelectorAll("img")))
  await Promise.all(images.map(async (image) => {
    image.loading = "eager"
    const src = image.getAttribute("src")
    if (!src?.startsWith("/") || src.startsWith("//")) return
    // Read the site's original artwork from the app before opening the print document.
    const response = await fetch(src, { mode: "same-origin", signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error("No se pudo cargar una imagen para imprimir.")
    const blob = await response.blob()
    const url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error("No se pudo preparar una imagen para imprimir."))
      reader.readAsDataURL(blob)
    })
    image.removeAttribute("srcset")
    image.src = url
  }))
}

export async function printCredential(load: () => Promise<CredentialData | undefined>) {
  // Open from the click, before waiting for the credential.
  const printWindow = window.open("", "_blank")
  if (!printWindow) throw new Error("Permite las ventanas emergentes para imprimir la credencial.")

  try {
    printWindow.document.write("<p>Preparando credencial...</p>")
    const savedCred = await load()
    if (!savedCred) {
      printWindow.close()
      return
    }
    const document = savedCred.designVersion?.document
    const size = dimensions(document?.orientation || "horizontal")
    const [frontMasks, backMasks] = document
      ? await Promise.all([preparePrintMasks(document.front, savedCred.areaColor), preparePrintMasks(document.back, savedCred.areaColor)])
      : []
    const frontContainer = window.document.createElement("div")
    const backContainer = window.document.createElement("div")
    const frontRoot = createRoot(frontContainer),
      backRoot = createRoot(backContainer)
    let frontHTML = "",
      backHTML = ""
    try {
      flushSync(() => {
        frontRoot.render(document
          ? <DesignCanvas document={document} side="front" data={savedCred} fixedSize showPlaceholders={false} printMasks={frontMasks} />
          : <CredentialFront data={savedCred} />)
        backRoot.render(document
          ? <DesignCanvas document={document} side="back" data={savedCred} fixedSize showPlaceholders={false} printMasks={backMasks} />
          : <CredentialBack data={savedCred} />)
      })
      if (!document) await prepareLegacyImages([frontContainer, backContainer])
      frontHTML = frontContainer.innerHTML
      backHTML = backContainer.innerHTML
    } finally {
      frontRoot.unmount()
      backRoot.unmount()
    }
    const appStyles = document ? "" : Array.from(window.document.styleSheets)
      .map((sheet) => {
        try {
          return Array.from(sheet.cssRules)
            .map((rule) => rule.cssText)
            .join("")
        } catch {
          return ""
        }
      })
      .join("")
    const scale = document ? 96 / 25.4 * Math.min(size.widthMm / size.width, size.heightMm / size.height) : 0.845
    printWindow.document.open()
    printWindow.document
      .write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Imprimir Credencial</title><style>${appStyles}</style><style>
      @page {size:${size.widthMm}mm ${size.heightMm}mm;margin:0;}
      html,body{margin:0;padding:0;width:${size.widthMm}mm;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
      .print-page{width:${size.widthMm}mm;height:${size.heightMm}mm;display:flex;justify-content:center;align-items:center;overflow:hidden;break-after:page;}
      .print-page:last-child{break-after:auto;}
      .credential-content{width:${size.width}px;height:${size.height}px;flex-shrink:0;transform:scale(${scale});transform-origin:center;}
    </style></head><body><div class="print-page"><div class="credential-content">${frontHTML}</div></div><div class="print-page"><div class="credential-content">${backHTML}</div></div></body></html>`)
    printWindow.document.close()
    await Promise.all(
      Array.from(printWindow.document.images).map(
        (img) =>
          new Promise<void>((resolve, reject) => {
            if (img.complete) {
              img.naturalWidth
                ? resolve()
                : reject(new Error("No se pudo cargar una imagen para imprimir."))
              return
            }
            const timeout = setTimeout(
              () => reject(new Error("Una imagen tardó demasiado en cargar.")),
              15000,
            )
            img.onload = () => {
              clearTimeout(timeout)
              resolve()
            }
            img.onerror = () => {
              clearTimeout(timeout)
              reject(new Error("No se pudo cargar una imagen para imprimir."))
            }
          }),
      ),
    )
    await printWindow.document.fonts.ready
    printWindow.focus()
    printWindow.print()
  } catch (error) {
    printWindow.close()
    throw error
  }
}
