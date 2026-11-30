import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { DesignCanvas } from "@/components/design-canvas"
import { blankDesignData, dimensions, type DesignDocument } from "@/lib/credential-designs"

export function downloadCredentialHtml(design: DesignDocument) {
  const container = document.createElement("div")
  const root = createRoot(container)
  const size = dimensions(design.orientation)
  let markup: string
  try {
    flushSync(() => root.render(
      <>
        <DesignCanvas document={design} side="front" data={blankDesignData} showPlaceholders={false} />
        <DesignCanvas document={design} side="back" data={blankDesignData} showPlaceholders={false} />
      </>,
    ))
    markup = container.innerHTML
  } finally {
    root.unmount()
  }
  const metadata = JSON.stringify(design).replace(/</g, "\\u003c")
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plantilla de credencial</title>
<style>body{margin:0;display:grid;gap:12px;justify-items:center;background:#f1f5f9;padding:12px;print-color-adjust:exact;-webkit-print-color-adjust:exact}
@page{size:${size.widthMm}mm ${size.heightMm}mm;margin:0}
@media print{body{display:block;padding:0;background:white}[data-design-side]{width:${size.widthMm}mm!important;break-after:page}[data-design-side]:last-child{break-after:auto}}</style>
</head><body><script id="credential-design-data" type="application/json">${metadata}</script>${markup}</body></html>`
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = "plantilla-credencial.html"
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
