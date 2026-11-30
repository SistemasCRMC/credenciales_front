"use client"

import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react"
import type { CredentialData } from "@/components/credential-designer"
import {
  dimensions,
  designFontStack,
  areaTypography,
  valueForField,
  formatDesignValue,
  generatedFieldLabels,
  type DesignDocument,
  type DesignSide,
  type DesignElement,
} from "@/lib/credential-designs"

interface Props {
  document: DesignDocument
  side: DesignSide
  data: CredentialData
  selectedId?: string | null
  showPlaceholders?: boolean
  showFieldLabels?: boolean
  showQrPlaceholder?: boolean
  fixedSize?: boolean
  printMasks?: ReadonlyMap<string, string>
  onSelect?: (id: string) => void
  onMove?: (id: string, x: number, y: number) => void
}
const fieldAbbreviations: Record<string, string[]> = {
  name: ["Nom.", "N."],
  area: ["Ár.", "A."],
  vigencia: ["Vig.", "V."],
  credentialId: ["ID"],
  verificationFolio: ["Folio", "Fol."],
  miembroDesde: ["Desde"],
  emergencyContact: ["Contacto"],
  telefono: ["Tel."],
  curp: ["CURP/NSS", "CURP"],
  extra_fechaDeNacimiento: ["F. nac.", "Nac."],
  tipoSangre: ["Sangre", "T. s."],
}

function PreviewFieldValue({ id, label, prefix }: { id: string; label: string; prefix: string }) {
  const value = useRef<HTMLSpanElement>(null)
  const [preview, setPreview] = useState({ text: `{${label}}`, fontSize: undefined as number | undefined })

  useLayoutEffect(() => {
    const span = value.current
    const box = span?.parentElement
    if (!span || !box) return
    const context = window.document.createElement("canvas").getContext("2d")
    if (!context) return
    const update = () => {
      const style = getComputedStyle(box)
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      const width = box.clientWidth - (Number.parseFloat(style.paddingInlineStart) || 0) - context.measureText(prefix).width
      const fontSize = Number.parseFloat(style.fontSize)
      const scale = Math.min(1, box.clientHeight / (fontSize * 1.15))
      const chars = Array.from(label)
      const short = (fieldAbbreviations[id] || []).map((part) => `{${part}}`)
      const truncated = chars.slice(0, -1).map((_, index) => `{${chars.slice(0, index + 1).join("")}.}`).reverse()
      const options = [`{${label}}`, ...short, ...truncated, "{…}"]
      const fit = options.find((option) => context.measureText(option).width * scale <= width)
      const text = fit || "{…}"
      const fittedScale = Math.min(scale, Math.max(0, width) / context.measureText(text).width)
      const fittedSize = fittedScale < 1 ? Math.round(fontSize * fittedScale * 100) / 100 : undefined
      setPreview((current) => current.text === text && current.fontSize === fittedSize ? current : { text, fontSize: fittedSize })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(box)
    if (box.parentElement) observer.observe(box.parentElement)
    return () => observer.disconnect()
  })

  return (
    <span ref={value} title={label} data-field-preview="" style={{ fontSize: preview.fontSize }}>
      {preview.text}
    </span>
  )
}

export function DesignCanvas({ document, side, data, selectedId, onSelect, onMove, showPlaceholders = true, showFieldLabels = false, showQrPlaceholder = false, fixedSize = false, printMasks }: Props) {
  const surface = useRef<HTMLDivElement>(null)
  const drag = useRef<{
    id: string
    pointerId: number
    startX: number
    startY: number
    x: number
    y: number
  } | null>(null)
  const size = dimensions(document.orientation)
  const face = document[side]
  const length = (pixels: number) => fixedSize ? `${pixels}px` : `${pixels / size.width * 100}cqw`
  const shortCardSide = Math.min(size.width, size.height)
  const cornerRadii = face.cornerRadii
    ? [size.width, size.height].map((axis) => face.cornerRadii!.map((radius) => `${shortCardSide * radius / axis}%`).join(" ")).join(" / ")
    : undefined
  const areaColor = /^#[a-f0-9]{6}$/i.test(data.areaColor) ? data.areaColor : undefined
  const move = (element: DesignElement, x: number, y: number) =>
    onMove?.(
      element.id,
      Math.max(0, Math.min(100 - element.width, x)),
      Math.max(0, Math.min(100 - element.height, y)),
    )
  const pointerDown = (event: PointerEvent<HTMLDivElement>, element: DesignElement) => {
    if (!onSelect || !onMove) return
    event.preventDefault()
    onSelect(element.id)
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      id: element.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: element.x,
      y: element.y,
    }
  }
  const pointerMove = (event: PointerEvent<HTMLDivElement>, element: DesignElement) => {
    const current = drag.current,
      rect = surface.current?.getBoundingClientRect()
    if (!current || current.id !== element.id || !rect) return
    move(
      element,
      current.x + ((event.clientX - current.startX) / rect.width) * 100,
      current.y + ((event.clientY - current.startY) / rect.height) * 100,
    )
  }
  const keyDown = (event: KeyboardEvent<HTMLDivElement>, element: DesignElement) => {
    if (!onMove) return
    const step = event.shiftKey ? 5 : 1
    const offset: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    if (offset[event.key]) {
      event.preventDefault()
      move(element, element.x + offset[event.key][0], element.y + offset[event.key][1])
    }
  }
  return (
    <div
      ref={surface}
      data-design-side={side}
      aria-label={side === "front" ? "Diseño frontal" : "Diseño trasero"}
      style={{
        position: "relative",
        width: size.width,
        maxWidth: fixedSize ? undefined : "100%",
        height: fixedSize ? size.height : undefined,
        aspectRatio: fixedSize ? undefined : `${size.width}/${size.height}`,
        borderRadius: cornerRadii,
        backgroundColor: "#ffffff",
        overflow: "hidden",
        containerType: fixedSize ? undefined : "inline-size",
        fontFamily: "Arial, sans-serif",
        flexShrink: 0,
      }}
    >
      {face.background && (
        <img
          src={face.background}
          alt="Diseño base"
          draggable={false}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "fill",
            pointerEvents: "none",
          }}
        />
      )}
      {face.elements
        .filter((e) => e.visible || onSelect)
        .map((element) => {
          const field = document.fields.find((f) => f.id === element.fieldId)
          const fieldId = element.fieldId || ""
          const label = fieldId === "name" && field?.label === "Nombre completo" ? "Nombre"
            : field?.label || (fieldId === "credentialId" ? "ID" : fieldId === "verificationFolio" ? generatedFieldLabels.verificationFolio : "Dato")
          const previewField = element.kind === "field" && showFieldLabels
          const value = element.kind === "field"
            ? formatDesignValue(valueForField(data, element.fieldId || ""), element.textCase)
            : ""
          const text = element.kind === "text" ? formatDesignValue(element.text, element.textCase) : `${element.text}${value}`
          const areaField = element.kind === "field" && fieldId === "area"
          const areaPadding = areaField && document.imported && !element.text && element.align === "left"
            ? size.width * .012 : 0
          const { fontSize, topPadding } = areaField ? areaTypography(element, size, areaPadding)
            : { fontSize: element.fontSize, topPadding: 0 }
          const accent = areaColor || element.color
          const accentStyle = element.areaStyle || (element.kind === "areaDecoration" ? "fill" : undefined)
          const border = `max(1px, ${length(size.width * .0065)}) solid ${accent}`
          const printableMask = printMasks?.get(element.id)
          const shortSide = Math.min(element.width * size.width, element.height * size.height) / 100
          const qrSquare = length(shortSide)
          const isPhoto = element.kind === "photo"
          const photoForeground = isPhoto ? element.photoForeground : undefined
          const photoUrl = data.photo && !data.photo.startsWith("/placeholder") ? data.photo : undefined
          const radius = (percent: number) => length(shortSide * percent / 100)
          const rounded = element.photoCorners
          const photoRadius = element.roundPhoto ? "50%" : rounded
            ? `${radius(rounded.top)} ${radius(rounded.top)} ${radius(rounded.bottom)} ${radius(rounded.bottom)}` : undefined
          const selected = Boolean(onSelect && selectedId === element.id)
          const style: CSSProperties = {
            position: "absolute",
            left: `${element.x}%`,
            top: `${element.y}%`,
            width: `${element.width}%`,
            height: `${element.height}%`,
            fontSize: length(fontSize),
            fontFamily: element.fontFamily ? designFontStack(element.fontFamily) : undefined,
            fontWeight: element.bold ? 700 : 400,
            color: accentStyle === "text" ? accent : element.color,
            backgroundColor: !printableMask && (element.areaMask || accentStyle === "fill" || accentStyle === "ellipse") ? accent : undefined,
            maskImage: element.areaMask && !printableMask ? `url("${element.areaMask}")` : undefined,
            maskSize: element.areaMask && !printableMask ? "100% 100%" : undefined,
            maskRepeat: element.areaMask && !printableMask ? "no-repeat" : undefined,
            border: !element.areaMask && (accentStyle === "outline" || accentStyle === "ellipseOutline") ? border : undefined,
            borderTop: !element.areaMask && accentStyle === "topLine" ? border : undefined,
            borderBottom: !element.areaMask && accentStyle === "bottomLine" ? border : undefined,
            borderRadius: isPhoto ? (photoForeground ? undefined : photoRadius) : accentStyle === "ellipse" || accentStyle === "ellipseOutline" ? "50%" : undefined,
            boxSizing: "border-box",
            paddingInlineStart: areaPadding ? length(areaPadding) : undefined,
            paddingBlockStart: topPadding ? length(topPadding) : undefined,
            textAlign: element.align,
            whiteSpace: previewField || areaField ? "pre" : "pre-wrap",
            overflowWrap: previewField || areaField ? "normal" : "anywhere",
            lineHeight: 1.15,
            overflow: "hidden",
            opacity: element.visible ? 1 : 0.35,
            outline: selected ? (isPhoto ? "none" : "2px solid #b91c1c") : undefined,
            outlineOffset: -2,
            touchAction: onSelect ? "none" : undefined,
            cursor: onSelect ? "move" : undefined,
          }
          return (
            <div
              key={element.id}
              style={style}
              data-credential-field={element.kind === "field" ? element.fieldId : element.kind === "photo" || element.kind === "qr" ? element.kind : undefined}
              data-credential-case={element.textCase}
              data-area-color={accentStyle || element.areaMask ? (element.areaMask ? "mask" : accentStyle) : undefined}
              role={onSelect ? "button" : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={
                onSelect
                  ? `${element.kind === "photo" ? "Fotografía" : element.kind === "qr" ? "Código QR" : element.kind === "areaDecoration" ? "Color del área" : (previewField ? label : text.trim() || label)}${element.visible ? "" : " (oculto)"}`
                  : undefined
              }
              aria-pressed={onSelect ? selectedId === element.id : undefined}
              onFocus={() => onSelect?.(element.id)}
              onPointerDown={(e) => pointerDown(e, element)}
              onPointerMove={(e) => pointerMove(e, element)}
              onPointerUp={() => {
                drag.current = null
              }}
              onPointerCancel={() => {
                drag.current = null
              }}
              onLostPointerCapture={() => {
                drag.current = null
              }}
              onKeyDown={(e) => keyDown(e, element)}
            >
              {printableMask ? (
                <img src={printableMask} alt="" style={{ display: "block", width: "100%", height: "100%" }} />
              ) : element.kind === "photo" || element.kind === "qr" ? (
                (isPhoto ? photoUrl : data.qrCodeUrl) ? (
                  <img
                    src={isPhoto ? photoUrl : data.qrCodeUrl}
                    alt={element.kind === "photo" ? "Fotografía" : "Código QR"}
                    draggable={false}
                    style={{
                      width: "100%",
                      height: "100%",
                      display: "block",
                      objectFit: isPhoto ? "cover" : "contain",
                      objectPosition: "center",
                      pointerEvents: "none",
                    }}
                  />
                ) : showPlaceholders || (element.kind === "qr" && showQrPlaceholder) ? (
                  <div
                    style={{
                      width: element.kind === "qr" ? qrSquare : "100%",
                      height: element.kind === "qr" ? qrSquare : "100%",
                      position: element.kind === "qr" ? "absolute" : undefined,
                      inset: element.kind === "qr" ? 0 : undefined,
                      margin: element.kind === "qr" ? "auto" : undefined,
                      boxSizing: "border-box",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: "#f1f5f9",
                      color: "#475569",
                      fontSize: length(size.width * .027),
                      border: photoForeground ? undefined : "1px dashed #94a3b8",
                    }}
                  >
                    {element.kind === "photo" ? "FOTOGRAFÍA" : "QR"}
                  </div>
                ) : null
              ) : element.kind === "field" ? (
                <>{element.text}{previewField
                  ? <PreviewFieldValue id={fieldId} label={label} prefix={element.text} />
                  : <span data-credential-value="">{value}</span>}</>
              ) : element.kind === "text" ? text : null}
              {photoForeground && (
                <img
                  src={photoForeground}
                  alt=""
                  draggable={false}
                  data-photo-foreground=""
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
                />
              )}
              {isPhoto && onSelect && (selected || (!photoForeground && !photoUrl && !showPlaceholders)) && (
                <span aria-hidden="true" data-photo-frame="" style={{
                  position: "absolute",
                  inset: 0,
                  boxSizing: "border-box",
                  borderRadius: photoRadius,
                  border: selected ? "2px solid #b91c1c" : "1px dashed #94a3b8",
                  pointerEvents: "none",
                }} />
              )}
            </div>
          )
        })}
    </div>
  )
}
