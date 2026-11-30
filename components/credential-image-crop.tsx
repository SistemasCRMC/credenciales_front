"use client"

import { useRef, type PointerEvent } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { boundRect, type ImageRect, type ImageSource } from "@/lib/credential-image-raster"

export function CredentialImageCrop({
  source, crop, busy, error, onChange, onApply, onClose,
}: {
  source: ImageSource
  crop: ImageRect
  busy: boolean
  error: string
  onChange: (crop: ImageRect) => void
  onApply: (recognize: boolean) => void
  onClose: () => void
}) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const full = { x: 0, y: 0, width: source.width, height: source.height }
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(source.width, (event.clientX - bounds.left) / bounds.width * source.width)),
      y: Math.max(0, Math.min(source.height, (event.clientY - bounds.top) / bounds.height * source.height)),
    }
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return
    const from = start.current
    const to = point(event)
    const rect = {
      x: Math.min(from.x, to.x), y: Math.min(from.y, to.y),
      width: Math.abs(from.x - to.x), height: Math.abs(from.y - to.y),
    }
    if (rect.width >= 20 && rect.height >= 20) onChange(boundRect(rect, source.width, source.height))
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent className="sm:max-w-2xl max-h-[95dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ajustar recorte de la credencial</DialogTitle>
          <DialogDescription>
            Arrastra sobre la imagen para dibujar un rectángulo nuevo. Volver a detectar reemplaza los
            elementos de esta cara. Recortar solo el fondo conserva los elementos y vuelve a incluir lo que aparezca impreso en la imagen original.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-center bg-slate-100 rounded p-2">
          <div
            className="relative overflow-hidden touch-none cursor-crosshair max-w-full"
            onPointerDown={(event) => {
              if (busy || event.button !== 0) return
              start.current = point(event)
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={move}
            onPointerUp={(event) => { move(event); start.current = null }}
            onLostPointerCapture={() => { start.current = null }}
          >
            <img src={source.url} alt="Imagen original de la credencial" className="block max-h-[48dvh] max-w-full object-contain" draggable={false} />
            <div className="pointer-events-none absolute border-2 border-red-600 shadow-[0_0_0_1000px_rgba(15,23,42,0.5)]" style={{
              left: `${crop.x / source.width * 100}%`,
              top: `${crop.y / source.height * 100}%`,
              width: `${crop.width / source.width * 100}%`,
              height: `${crop.height / source.height * 100}%`,
            }} />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {([["x", "Izquierda"], ["y", "Arriba"], ["width", "Ancho"], ["height", "Alto"]] as const).map(([key, label]) => (
            <label key={key} className="space-y-1 text-sm">
              <span>{label} (px)</span>
              <input
                className="block min-w-0 w-full rounded-md border border-slate-300 px-2 py-1"
                type="number" value={crop[key]} min={key === "width" || key === "height" ? 20 : 0} disabled={busy}
                onChange={(event) => onChange(boundRect({
                  ...crop, [key]: Number(event.target.value),
                }, source.width, source.height))}
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => onChange(source.autoCrop)}>Recorte automático</Button>
          <Button variant="outline" disabled={busy} onClick={() => onChange(full)}>Quitar recorte</Button>
        </div>
        {error && <p className="text-sm text-red-800" role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy || crop.width < 20 || crop.height < 20} onClick={() => onApply(false)}>
            Recortar solo el fondo
          </Button>
          <Button className="bg-red-700 hover:bg-red-800" disabled={busy || crop.width < 20 || crop.height < 20} onClick={() => onApply(true)}>
            {busy ? "Reconociendo…" : "Recortar y volver a detectar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
