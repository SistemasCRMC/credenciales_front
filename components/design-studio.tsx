"use client"

import { prepareCredentialVersion } from "@/lib/prepare-credential-design"
import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react"
import Link from "next/link"
import axios from "axios"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { CredentialImageCrop } from "@/components/credential-image-crop"
import { downloadCredentialHtml } from "@/lib/download-credential-html"
import { importCredentialHtml } from "@/lib/import-credential-html"
import { existingField, importCredentialImage, type RegisteredField } from "@/lib/credential-image-import"
import { cropImage, detectCardCornerRadii, encodeBackground, eraseRect, readImageSource, type ImageRect, type ImageSource } from "@/lib/credential-image-raster"
import { DesignCanvas } from "@/components/design-canvas"
import { designSchema, extraFieldId, fontFamilies } from "@/lib/credential-design-schema"
import {
  API_URL,
  blankDesignData,
  fieldLabels,
  coreFields,
  designHeaders,
  dimensions,
  formatDesignDate,
  generatedFieldLabels,
  makeElement,
  newDesign,
  sampleData,
  type DesignDocument,
  type DesignElement,
  type DesignHistoryItem,
  type DesignSide,
  type DesignVersion,
} from "@/lib/credential-designs"


const inputStyle =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-red-700"
function Control({ label, children, help }: { label: string; children: ReactNode; help?: string }) {
  const id = useId()
  return (
    <div className="text-sm font-medium text-slate-800 space-y-1">
      <label className="block" htmlFor={id}>
        {label}
      </label>
      {cloneElement(children as ReactElement<{ id?: string; "aria-describedby"?: string }>, {
        id,
        "aria-describedby": help ? `${id}-help` : undefined,
      })}
      {help && (
        <p id={`${id}-help`} className="text-xs font-normal text-slate-500">
          {help}
        </p>
      )}
    </div>
  )
}
function elementName(element: DesignElement, doc: DesignDocument) {
  if (element.kind === "photo") return "Fotografía"
  if (element.kind === "qr") return "Código QR"
  if (element.kind === "areaDecoration") return "Color dinámico del área"
  if (element.kind === "text") return element.text || "Texto sin título"
  return doc.fields.find((f) => f.id === element.fieldId)?.label || "ID de credencial"
}

type HistoryVersion = DesignVersion & DesignHistoryItem & { pinned: boolean }

interface DesignHistoryPage {
  versions: HistoryVersion[]
  fields: RegisteredField[]
  activeId: number | null
  page: number
  totalPages: number
}

function designErrorMessage(error: unknown) {
  return axios.isAxiosError(error)
    ? error.response?.data?.message || "No se pudo conectar con el servidor. Intenta nuevamente."
    : error instanceof Error ? error.message : "No se pudo completar la acción."
}

export function DesignStudio() {
  const [draft, setDraft] = useState<DesignDocument | null>(null)
  const [name, setName] = useState("Diseño de credenciales")
  const [activeId, setActiveId] = useState<number | null>(null)
  const [history, setHistory] = useState<HistoryVersion[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [historyError, setHistoryError] = useState("")
  const [historyNotice, setHistoryNotice] = useState("")
  const [activationTarget, setActivationTarget] = useState<DesignVersion | null>(null)
  const [needsImport, setNeedsImport] = useState(false)
  const [side, setSide] = useState<DesignSide>("front")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tab, setTab] = useState<"design" | "fields">("design")
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [confirmSave, setConfirmSave] = useState(false)
  const [newFieldLabel, setNewFieldLabel] = useState("")
  const [registeredFields, setRegisteredFields] = useState<RegisteredField[]>([])
  const [knownFieldIds, setKnownFieldIds] = useState<string[]>([])
  const [sources, setSources] = useState<Partial<Record<DesignSide, { source: ImageSource; crop: ImageRect }>>>({})
  const [cropEditor, setCropEditor] = useState<{ side: DesignSide; crop: ImageRect } | null>(null)
  const [showExamples, setShowExamples] = useState(false)
  const undo = useRef<DesignDocument[]>([])
  const [undoCount, setUndoCount] = useState(0)
  const updateError = (err: unknown) => setError(designErrorMessage(err))

  const load = useCallback(async (requestedPage: number, signal?: AbortSignal) => {
    setLoading(true)
    setHistoryError("")
    try {
      const { data } = await axios.get<DesignHistoryPage>(`${API_URL}/designs`, {
        headers: designHeaders(), params: { page: requestedPage }, signal,
      })
      const preparedDocuments = new Map<number, ReturnType<typeof prepareCredentialVersion>>()
      const versions = await Promise.all(data.versions.map(async (version) => {
        const preparation = preparedDocuments.get(version.id) ?? prepareCredentialVersion(version)
        preparedDocuments.set(version.id, preparation)
        const prepared = await preparation
        return { ...version, document: prepared?.document ?? version.document }
      }))
      if (signal?.aborted) return
      setHistory(versions)
      setRegisteredFields(data.fields)
      setActiveId(data.activeId)
      setPage(data.page)
      setTotalPages(data.totalPages)
    } catch (err) {
      if (!signal?.aborted) setHistoryError(designErrorMessage(err))
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    void load(1, controller.signal)
    return () => controller.abort()
  }, [load])
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault()
        event.returnValue = ""
      }
    }
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [dirty])
  const commit = (next: DesignDocument) => {
    if (!draft) return
    undo.current = [...undo.current.slice(-24), draft]
    setUndoCount(undo.current.length)
    setDraft(next)
    setDirty(true)
    setNotice("")
  }
  const undoChange = () => {
    const last = undo.current.pop()
    if (last) {
      setDraft(last)
      setUndoCount(undo.current.length)
      setDirty(true)
      setSelectedId(null)
    }
  }
  const patchElement = (id: string, patch: Partial<DesignElement>) => {
    if (!draft) return
    commit({
      ...draft,
      [side]: {
        ...draft[side],
        elements: draft[side].elements.map((e) => {
          if (e.id !== id) return e
          const next = { ...e, ...patch }
          // The extracted artwork is registered to its original spot on the card.
          if (e.kind === "photo" && (e.photoForeground || e.photoCorners) &&
            (["x", "y", "width", "height", "roundPhoto", "photoCorners"] as const).some((key) => next[key] !== e[key])) {
            next.photoForeground = null
          }
          return { ...next, x: Math.min(next.x, 100 - next.width), y: Math.min(next.y, 100 - next.height) }
        }),
      },
    })
  }
  const addElement = (kind: DesignElement["kind"], fieldId?: string) => {
    if (!draft) return
    if (draft[side].elements.length >= 80) {
      setError("Esta cara ya tiene 80 elementos. Elimina alguno para agregar otro.")
      return
    }
    const size = dimensions(draft.orientation)
    const qrSide = Math.min(size.width, size.height) * .22
    const element = makeElement(kind, kind === "qr"
      ? { width: qrSide / size.width * 100, height: qrSide / size.height * 100 }
      : { fieldId })
    const elements = kind === "areaDecoration" ? [element, ...draft[side].elements] : [...draft[side].elements, element]
    commit({ ...draft, [side]: { ...draft[side], elements } })
    setSelectedId(element.id)
  }
  const removeElement = () => {
    if (!draft || !selectedId) return
    commit({
      ...draft,
      [side]: { ...draft[side], elements: draft[side].elements.filter((e) => e.id !== selectedId) },
    })
    setSelectedId(null)
  }
  const applyImage = async (source: ImageSource, crop: ImageRect, target: DesignSide, recognize: boolean) => {
    if (!draft) return
    if (recognize) {
      const result = await importCredentialImage(source, crop, draft, target, registeredFields)
      if (!result.detected) throw new Error("No se detectaron elementos. Ajusta el recorte o importa solo el fondo.")
      commit(result.document)
      setShowExamples(false)
      setNotice(`${result.detected} elementos detectados. Revisa las zonas con datos de ejemplo y edita los campos antes de guardar.`)
    } else {
      const { canvas, context } = await cropImage(source, crop)
      const cornerRadii = detectCardCornerRadii(context.getImageData(0, 0, canvas.width, canvas.height))
      const orientation = needsImport ? (canvas.width >= canvas.height ? "horizontal" : "vertical") : draft.orientation
      commit({
        ...draft, orientation, imported: needsImport || draft.imported,
        [target]: { ...draft[target], background: encodeBackground(canvas), cornerRadii },
      })
      setNotice("Recorte del fondo aplicado. Las posiciones de tus elementos se conservaron.")
    }
    setSources((previous) => ({ ...previous, [target]: { source, crop } }))
    setSelectedId(null)
    setCropEditor(null)
  }
  const uploadBackground = async (file?: File) => {
    if (!file || !draft) return
    setError("")
    setUploading(true)
    const target = side
    try {
      const source = await readImageSource(file)
      setSources((previous) => ({ ...previous, [target]: { source, crop: source.autoCrop } }))
      await applyImage(source, source.autoCrop, target, true)
    } catch (err) {
      updateError(err)
    } finally {
      setUploading(false)
    }
  }
  const importBaseFile = async (file?: File) => {
    if (!file || !draft) return
    setError("")
    setUploading(true)
    try {
      if (/\.html?$/i.test(file.name) || file.type === "text/html") {
        const document = await importCredentialHtml(file)
        commit(document)
        setKnownFieldIds(document.fields.filter((field) =>
          registeredFields.some((known) => known.id === field.id),
        ).map((field) => field.id))
      } else {
        const source = await readImageSource(file)
        try {
          await applyImage(source, source.autoCrop, "front", true)
        } catch (err) {
          await applyImage(source, source.autoCrop, "front", false)
          setNotice("La imagen se cargó como fondo. Puedes agregar los datos manualmente o volver a intentar el reconocimiento.")
          updateError(err)
        }
      }
      setName(file.name.replace(/\.[^.]+$/, "").trim().slice(0, 120) || "Diseño de credenciales")
      setNeedsImport(false)
    } catch (err) {
      updateError(err)
    } finally {
      setUploading(false)
    }
  }

  const applyCrop = async (recognize: boolean) => {
    if (!cropEditor) return
    const { side: target, crop } = cropEditor
    const source = sources[target]?.source
    if (!source) return
    setUploading(true)
    setError("")
    try {
      await applyImage(source, crop, target, recognize)
    } catch (err) {
      updateError(err)
    } finally {
      setUploading(false)
    }
  }
  const cleanBackground = async (element: DesignElement) => {
    if (!draft || !draft[side].background) return
    setUploading(true)
    setError("")
    try {
      const image = new Image()
      image.src = draft[side].background
      await image.decode()
      const width = image.naturalWidth
      const height = image.naturalHeight
      const bounds = { x: 0, y: 0, width, height }
      const { canvas, context } = await cropImage({ url: image.src, width, height, autoCrop: bounds }, bounds)
      const pixels = context.getImageData(0, 0, width, height)
      eraseRect(pixels, {
        x: Math.round(element.x * width / 100), y: Math.round(element.y * height / 100),
        width: Math.round(element.width * width / 100), height: Math.round(element.height * height / 100),
      }, true)
      context.putImageData(pixels, 0, 0)
      commit({ ...draft, [side]: { ...draft[side], background: encodeBackground(canvas) } })
      setNotice("Zona limpiada en el fondo.")
    } catch (err) {
      updateError(err)
    } finally {
      setUploading(false)
    }
  }
  const save = async () => {
    if (!draft) return
    setBusy(true)
    setError("")
    try {
      const invalidField = pendingFields.find((field) => extraFieldId(field.label) !== field.id)
      if (invalidField) throw new Error(`Revisa el nombre de «${invalidField.label}». Usa un nombre de dato distinto y válido.`)
      const parsed = designSchema.safeParse(draft)
      if (!name.trim()) throw new Error("Escribe un nombre para identificar esta versión.")
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "Revisa el diseño.")
      const response = await axios.post(
        `${API_URL}/designs`,
        { name: name.trim(), document: parsed.data, expectedActiveId: activeId },
        { headers: designHeaders() },
      )
      setActiveId(response.data.version.id)
      setDraft(null)
      setDirty(false)
      setConfirmSave(false)
      setHistoryNotice("Se guardó el diseño y quedó activo.")
      await load(1)
    } catch (err) {
      updateError(err)
    } finally {
      setBusy(false)
    }
  }
  const activate = async () => {
    if (!activationTarget) return
    setBusy(true)
    setHistoryError("")
    try {
      await axios.post(
        `${API_URL}/designs/${activationTarget.id}/activate`,
        { expectedActiveId: activeId },
        { headers: designHeaders() },
      )
      setActiveId(activationTarget.id)
      setActivationTarget(null)
      setHistoryNotice(`«${activationTarget.name}» es el diseño activo.`)
      await load(1)
    } catch (err) {
      setActivationTarget(null)
      setHistoryError(designErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const isPending = (id: string) =>
    id.startsWith("extra_") && !knownFieldIds.includes(id) && !registeredFields.some((field) => field.id === id)

  const updateFieldLabel = (id: string, label: string, normalize = false) => {
    if (!draft) return
    const normalizedId = normalize && isPending(id) ? extraFieldId(label) : id
    const proposed = normalizedId && !draft.fields.some((field) => field.id !== id && field.id.toLowerCase() === normalizedId.toLowerCase())
      ? normalizedId : id
    if (proposed === id && draft.fields.find((field) => field.id === id)?.label === label) return
    const updateFace = (face: DesignDocument["front"]) => ({
      ...face, elements: face.elements.map((element) =>
        element.fieldId === id ? { ...element, fieldId: proposed } : element),
    })
    commit({
      ...draft,
      fields: draft.fields.map((field) => field.id === id ? { ...field, label, id: proposed } : field),
      front: updateFace(draft.front), back: updateFace(draft.back),
    })
  }
  const addField = () => {
    const label = newFieldLabel.trim()
    if (!draft) return
    const known = existingField(label, [...draft.fields, ...registeredFields])
    const id = known || extraFieldId(label)
    if (!id) {
      setError("Escribe un nombre de dato que contenga letras o números.")
      return
    }
    if (Object.hasOwn(generatedFieldLabels, id) || id === "qr") {
      setError("El ID, el folio y el código QR se generan al emitir. Agrégalos desde la cara de la credencial.")
      return
    }
    const present = draft.fields.find((field) => field.id === id)
    if (present?.enabled) {
      setError("Ese dato ya está en el formulario.")
      return
    }
    if (!present && draft.fields.length >= 60) {
      setError("Puedes tener hasta 60 datos por diseño.")
      return
    }
    const registered = registeredFields.find((field) => field.id === id)
    commit({
      ...draft,
      fields: present ? draft.fields.map((field) => field.id === id ? { ...field, enabled: true } : field) : [
        ...draft.fields,
        { id, label: registered?.label || fieldLabels[id] || label, type: registered?.type || "text", enabled: true, required: false },
      ],
    })
    setNewFieldLabel("")
    setError("")
  }
  const removeField = (id: string) => {
    if (!draft || coreFields.includes(id)) return
    if (
      !window.confirm(
        "¿Retirar este dato del formulario y de ambas caras? Los valores ya guardados permanecerán en el registro y en las versiones anteriores.",
      )
    )
      return
    const clean = (face: DesignDocument["front"]) => ({
      ...face,
      elements: face.elements.filter((e) => e.fieldId !== id),
    })
    commit({
      ...draft,
      fields: draft.fields.map((f) => (f.id === id ? { ...f, enabled: false, required: false } : f)),
      front: clean(draft.front),
      back: clean(draft.back),
    })
    setSelectedId(null)
  }
  const openEditor = (version?: DesignVersion) => {
    const base = version?.document ?? {
      ...newDesign(),
      front: { background: "", elements: [] },
      back: { background: "", elements: [] },
    }
    setDraft(structuredClone(base))
    setNeedsImport(!version)
    setName(version ? `Copia de ${version.name}`.slice(0, 120) : "Diseño de credenciales")
    setKnownFieldIds(version?.document.fields.map((field) => field.id) ?? [])
    setSources({})
    setCropEditor(null)
    setShowExamples(false)
    setNewFieldLabel("")
    setTab("design")
    setSelectedId(null)
    setSide("front")
    setError("")
    setNotice("")
    setDirty(false)
    setUndoCount(0)
    undo.current = []
  }

  const closeEditor = () => {
    if (busy || uploading || (dirty && !window.confirm("¿Cerrar el editor y descartar los cambios?"))) return
    setDraft(null)
    setDirty(false)
    setCropEditor(null)
    setConfirmSave(false)
  }

  const selected = draft?.[side].elements.find((e) => e.id === selectedId)
  const minimumSize = selected?.kind === "areaDecoration" ? 0.1 : 2
  const pendingFields = draft?.fields.filter((field) => field.enabled && isPending(field.id)) || []
  const currentSource = sources[side]

  return (
    <main className="max-w-[1400px] mx-auto px-4 py-8 text-slate-900">
      <div className="flex flex-wrap justify-between gap-4 items-start mb-6">
        <div>
          <p className="text-sm font-medium text-red-700 mb-1">Administración · Credenciales</p>
          <h1 className="text-3xl font-bold tracking-tight">Diseño de Credenciales</h1>
          <p className="text-slate-600 mt-2">Historial de diseños de credencial</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {history.length > 0 && (
            <Button className="bg-red-700 hover:bg-red-800" disabled={loading || busy} onClick={() => openEditor()}>
              Nuevo diseño
            </Button>
          )}
          <Link href="/dashboard" className="text-sm border border-slate-300 rounded-md px-4 py-2 bg-white">
            Regresar
          </Link>
        </div>
      </div>
      {historyError && (
        <div role="alert" className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-4 mb-4">
          {historyError}
          <Button variant="outline" className="ml-3" disabled={loading || busy} onClick={() => void load(page)}>
            Recargar
          </Button>
        </div>
      )}
      {historyNotice && <p role="status" className="bg-green-50 border border-green-200 text-green-800 rounded-lg p-4 mb-4">{historyNotice}</p>}
      {loading ? (
        <p role="status" className="py-12 text-center text-slate-600">Cargando diseños…</p>
      ) : history.length === 0 ? (
        !historyError && (
          <div className="min-h-80 bg-white border border-slate-200 rounded-xl flex flex-col gap-4 items-center justify-center p-6">
            <p className="text-slate-600">Aún no hay diseños de credencial.</p>
            <Button className="bg-red-700 hover:bg-red-800" onClick={() => openEditor()}>Nueva credencial</Button>
          </div>
        )
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {history.map((version) => (
              <article key={`${version.id}-${version.pinned ? "pinned" : "history"}`} aria-label={version.name} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 flex flex-col gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold break-words">{version.name}</h2>
                    {version.pinned && <span className="rounded bg-red-50 px-2 py-1 text-xs font-medium text-red-700">Fijado</span>}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Versión {version.id} · {formatDesignDate(version.createdAt)}</p>
                  <p className="mt-1 text-xs text-slate-500">Guardado por {version.author}</p>
                  {version.lastActivatedAt && <p className="mt-1 text-xs text-slate-500">Última aplicación: {formatDesignDate(version.lastActivatedAt)}</p>}
                </div>
                <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-100 p-3 flex-1">
                  {(["front", "back"] as const).map((face) => (
                    <div key={face} className="min-w-0 text-center">
                      <p className="mb-2 text-xs text-slate-600">{face === "front" ? "Frente" : "Reverso"}</p>
                      <div className="mx-auto flex justify-center items-center min-h-32" style={{ maxWidth: version.document.orientation === "vertical" ? 100 : 176 }}>
                        <DesignCanvas document={version.document} side={face} data={sampleData} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant={version.id === activeId ? "outline" : "default"}
                    className={version.id === activeId ? undefined : "bg-red-700 hover:bg-red-800"}
                    disabled={version.id === activeId || busy} onClick={() => setActivationTarget(version)}>
                    {version.id === activeId ? "Diseño activo" : "Poner como diseño activo"}
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => openEditor(version)}>Editar una copia</Button>
                </div>
              </article>
            ))}
          </div>
          {totalPages > 1 && (
            <nav aria-label="Paginación del historial" className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button variant="outline" disabled={page === 1 || busy} onClick={() => void load(page - 1)}>Anterior</Button>
              <span className="text-sm text-slate-600" aria-live="polite">Página {page} de {totalPages}</span>
              <Button variant="outline" disabled={page === totalPages || busy} onClick={() => void load(page + 1)}>Siguiente</Button>
            </nav>
          )}
        </>
      )}
      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) closeEditor() }}>
        <DialogContent className={needsImport ? "w-[calc(100%_-_1rem)] sm:max-w-lg" : "w-[calc(100%_-_1rem)] max-w-[1320px] max-h-[94dvh] overflow-y-auto"}>
          <DialogHeader>
            <DialogTitle>{needsImport ? "Nuevo diseño" : "Editar diseño de credencial"}</DialogTitle>
            <DialogDescription>{needsImport ? "Sube una imagen base o un HTML exportado desde el editor." : "Edita las dos caras y los campos de la credencial."}</DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="text-sm text-red-800 bg-red-50 rounded p-3">{error}</p>}
          {notice && <p role="status" className="text-sm text-green-800 bg-green-50 rounded p-3">{notice}</p>}
          {needsImport ? (
            <Control label="Imagen base o HTML de la credencial">
              <input type="file" className={inputStyle} accept="image/png,image/jpeg,image/webp,text/html,.html,.htm" disabled={uploading}
                onChange={(event) => { void importBaseFile(event.target.files?.[0]); event.target.value = "" }} />
            </Control>
          ) : draft && (
            <>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-4 mb-5">
            <div className="w-full min-w-0 sm:flex-1 sm:w-auto sm:min-w-64">
              <Control label="Nombre de esta versión">
                <input
                  className={inputStyle}
                  value={name}
                  maxLength={120}
                  disabled={busy || uploading}
                  onChange={(e) => {
                    setName(e.target.value)
                    setDirty(true)
                  }}
                  placeholder="Ej. Credencial institucional 2027"
                />
              </Control>
            </div>
            <p className="text-sm text-slate-500 py-2">
              {dirty ? "Cambios sin guardar" : "Borrador"}
            </p>
            <Button variant="outline" disabled={busy || uploading} onClick={() => downloadCredentialHtml(draft)}>
              Descargar HTML
            </Button>
            <Button
              disabled={busy || uploading}
              onClick={() => setConfirmSave(true)}
              className="bg-red-700 hover:bg-red-800 text-white"
            >
              {busy ? "Guardando..." : "Guardar y aplicar diseño"}
            </Button>
          </div>
          <nav
            aria-label="Secciones del editor"
            className="flex flex-wrap border-b border-slate-200 gap-1 mb-6"
          >
            {(
              [
                ["design", "1. Diseño de ambas caras"],
                ["fields", "2. Datos del formulario"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                onClick={() => setTab(value)}
                aria-current={tab === value ? "page" : undefined}
                className={`px-4 py-3 text-sm border-b-2 ${tab === value ? "border-red-700 text-red-800 font-semibold" : "border-transparent text-slate-600 hover:bg-slate-100"}`}
              >
                {label}
              </button>
            ))}
          </nav>
          <fieldset disabled={busy || uploading} className="min-w-0">
            {tab === "design" && (
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px] gap-6 items-start">
                <section className="min-w-0 bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="p-4 border-b flex flex-wrap gap-4 items-center justify-between">
                    <div className="flex gap-2" aria-label="Cara de la credencial">
                      {(["front", "back"] as const).map((value) => (
                        <Button
                          key={value}
                          variant={side === value ? "default" : "outline"}
                          className={side === value ? "bg-red-700 hover:bg-red-800" : ""}
                          onClick={() => {
                            setSide(value)
                            setSelectedId(null)
                          }}
                          aria-pressed={side === value}
                        >
                          {value === "front" ? "Frente" : "Reverso"}
                        </Button>
                      ))}
                    </div>
                    <Button variant="outline" onClick={undoChange} disabled={!undoCount || busy || uploading}>
                      Deshacer último cambio
                    </Button>
                  </div>
                  <div className="p-5 sm:p-10 bg-slate-100 min-h-80 flex items-center justify-center overflow-hidden">
                    <DesignCanvas
                      document={draft}
                      side={side}
                      data={showExamples ? sampleData : blankDesignData}
                      showPlaceholders={showExamples || !draft[side].background}
                      showFieldLabels={!showExamples}
                      showQrPlaceholder
                      selectedId={selectedId}
                      onSelect={busy || uploading ? undefined : setSelectedId}
                      onMove={busy || uploading ? undefined : (id, x, y) => patchElement(id, { x, y })}
                    />
                  </div>
                  <div className="p-4 border-t text-sm text-slate-600">
                    Selecciona un elemento para editarlo. Arrástralo para moverlo o usa las flechas del
                    teclado.
                    <label className="mt-2 flex items-center gap-2">
                      <input type="checkbox" checked={showExamples} onChange={(event) => setShowExamples(event.target.checked)} />
                      Mostrar datos de ejemplo
                    </label>
                  </div>
                  <div className="p-4 border-t space-y-3">
                    <h2 className="font-semibold text-sm">Elementos de esta cara</h2>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" onClick={() => addElement("text")}>
                        Agregar texto fijo
                      </Button>
                      <Button variant="outline" onClick={() => addElement("photo")}>
                        Agregar fotografía
                      </Button>
                      <Button variant="outline" onClick={() => addElement("qr")}>
                        Agregar código QR
                      </Button>
                      <Button variant="outline" onClick={() => addElement("areaDecoration")}>
                        Agregar color de área
                      </Button>
                    </div>
                    <Control label="Agregar un dato de la persona">
                      <select
                        className={inputStyle}
                        value=""
                        onChange={(e) => {
                          if (e.target.value) addElement("field", e.target.value)
                        }}
                      >
                        <option value="">Elige un dato para colocarlo en la credencial</option>
                        {draft.fields
                          .filter((f) => f.enabled && f.id !== "photo")
                          .map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.label}
                            </option>
                          ))}
                        {Object.entries(generatedFieldLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                      </select>
                    </Control>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {draft[side].elements.map((e) => (
                        <button
                          key={e.id}
                          onClick={() => setSelectedId(e.id)}
                          className={`text-left text-sm px-3 py-2 rounded border truncate ${e.id === selectedId ? "border-red-700 bg-red-50" : "border-slate-200"}`}
                        >
                          {elementName(e, draft)}
                          {e.visible ? "" : " · Oculto"}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
                <aside className="bg-white rounded-xl border border-slate-200 p-5 space-y-5">
                  <h2 className="font-semibold text-lg">
                    {selected ? "Editar elemento" : "Preparar diseño base"}
                  </h2>
                  {selected ? (
                    <>
                      {(selected.kind === "text" || selected.kind === "field") && (
                        <Control label="Vincular a un dato">
                          <select className={inputStyle} value={selected.fieldId || ""} onChange={(event) => {
                            const fieldId = event.target.value
                            patchElement(selected.id, {
                              kind: fieldId ? "field" : "text", fieldId: fieldId || undefined,
                              text: selected.kind === "text" && fieldId ? "" : selected.text,
                              areaStyle: fieldId === "area" ? selected.areaStyle : undefined,
                            })
                          }}>
                            <option value="">Texto fijo</option>
                            {draft.fields.filter((field) => field.enabled && field.id !== "photo").map((field) =>
                              <option key={field.id} value={field.id}>{field.label}</option>,
                            )}
                            {Object.entries(generatedFieldLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                          </select>
                        </Control>
                      )}
                      {(selected.kind === "text" || selected.kind === "field") && (
                        <>
                          <Control label={selected.kind === "text" ? "Texto fijo" : "Texto antes del dato"}>
                            <textarea
                              className={inputStyle}
                              value={selected.text}
                              maxLength={2500}
                              rows={3}
                              onChange={(e) => patchElement(selected.id, { text: e.target.value })}
                            />
                          </Control>
                          <Control label="Tipografía">
                            <select className={inputStyle} value={selected.fontFamily || "Arial"} onChange={(event) =>
                              patchElement(selected.id, { fontFamily: event.target.value as DesignElement["fontFamily"] })}>
                              {fontFamilies.map((font) => <option key={font}>{font}</option>)}
                            </select>
                          </Control>
                          <Control label="Uso de mayúsculas">
                            <select className={inputStyle} value={selected.textCase || "original"} onChange={(event) =>
                              patchElement(selected.id, { textCase: event.target.value as DesignElement["textCase"] })}>
                              <option value="original">Como se captura</option>
                              <option value="upper">TODO EN MAYÚSCULAS</option>
                              <option value="lower">todo en minúsculas</option>
                              <option value="title">Inicial De Cada Palabra En Mayúscula</option>
                              <option value="lowerTitle">iNICIAL dE cADA pALABRA eN mINÚSCULA</option>
                              <option value="sentence">Primera letra mayúscula</option>
                              <option value="lowerFirst">primera letra minúscula</option>
                            </select>
                          </Control>
                          <div className="grid grid-cols-2 gap-3">
                            <Control label="Tamaño de letra">
                              <input
                                className={inputStyle}
                                type="number"
                                min={5}
                                max={60}
                                value={selected.fontSize}
                                onChange={(e) =>
                                  patchElement(selected.id, {
                                    fontSize: Math.max(5, Math.min(60, Number(e.target.value))),
                                  })
                                }
                              />
                            </Control>
                            <Control label="Color del texto">
                              <input
                                className="w-full h-10"
                                type="color"
                                value={selected.color}
                                onChange={(e) => patchElement(selected.id, { color: e.target.value })}
                              />
                            </Control>
                          </div>
                          <Control label="Alineación">
                            <select
                              className={inputStyle}
                              value={selected.align}
                              onChange={(e) =>
                                patchElement(selected.id, { align: e.target.value as DesignElement["align"] })
                              }
                            >
                              <option value="left">Izquierda</option>
                              <option value="center">Centro</option>
                              <option value="right">Derecha</option>
                            </select>
                          </Control>
                          <label className="flex gap-2 text-sm items-center">
                            <input
                              type="checkbox"
                              checked={selected.bold}
                              onChange={(e) => patchElement(selected.id, { bold: e.target.checked })}
                            />
                            Texto en negrita
                          </label>
                        </>
                      )}
                      {selected.kind === "photo" && (
                        <>
                          <label className="flex gap-2 items-center text-sm">
                            <input type="checkbox" checked={selected.roundPhoto || false} onChange={(event) =>
                              patchElement(selected.id, { roundPhoto: event.target.checked })} />
                            Fotografía circular
                          </label>
                          {!selected.roundPhoto && (
                            <div className="grid grid-cols-2 gap-3">
                              {([["top", "Radio superior"], ["bottom", "Radio inferior"]] as const).map(([corner, label]) => (
                                <Control key={corner} label={`${label} (%)`}>
                                  <input
                                    className={inputStyle}
                                    type="number"
                                    min={0}
                                    max={50}
                                    step={0.1}
                                    value={selected.photoCorners?.[corner] ?? 0}
                                    onChange={(event) => patchElement(selected.id, {
                                      photoCorners: {
                                        top: selected.photoCorners?.top ?? 0,
                                        bottom: selected.photoCorners?.bottom ?? 0,
                                        [corner]: Math.max(0, Math.min(50, Number(event.target.value))),
                                      },
                                    })}
                                  />
                                </Control>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                      {(selected.kind === "areaDecoration" || selected.fieldId === "area") && (
                        <>
                          <Control label="Aplicar color del área a">
                            <select className={inputStyle} value={selected.areaMask ? "mask" : selected.areaStyle || (selected.kind === "areaDecoration" ? "fill" : "")}
                              onChange={(event) => {
                                const value = event.target.value
                                if (value !== "mask") patchElement(selected.id, {
                                  areaStyle: (value || undefined) as DesignElement["areaStyle"], areaMask: undefined,
                                })
                              }}>
                              {selected.areaMask && <option value="mask">Figura detectada</option>}
                              {selected.kind === "field" && <option value="">Color fijo</option>}
                              {selected.kind === "field" && <option value="text">Texto</option>}
                              <option value="fill">Fondo rectangular</option>
                              <option value="outline">Marco rectangular</option>
                              <option value="ellipse">Fondo circular u oval</option>
                              <option value="ellipseOutline">Marco circular u oval</option>
                              <option value="topLine">Línea superior</option>
                              <option value="bottomLine">Línea inferior</option>
                            </select>
                          </Control>
                          {selected.kind === "areaDecoration" && (
                            <Control label="Color en la plantilla vacía">
                              <input className="w-full h-10" type="color" value={selected.color}
                                onChange={(event) => patchElement(selected.id, { color: event.target.value })} />
                            </Control>
                          )}
                        </>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        {(
                          [
                            ["x", "Posición horizontal"],
                            ["y", "Posición vertical"],
                            ["width", "Ancho"],
                            ["height", "Alto"],
                          ] as const
                        ).map(([key, label]) => (
                          <Control key={key} label={`${label} (%)`}>
                            <input
                              className={inputStyle}
                              type="number"
                              step={minimumSize === 0.1 ? 0.1 : 1}
                              min={key === "width" || key === "height" ? minimumSize : 0}
                              max={
                                key === "x" ? 100 - selected.width : key === "y" ? 100 - selected.height : 100
                              }
                              value={Math.round(selected[key] * 10) / 10}
                              onChange={(e) => {
                                const min = key === "width" || key === "height" ? minimumSize : 0
                                const max =
                                  key === "x"
                                    ? 100 - selected.width
                                    : key === "y"
                                      ? 100 - selected.height
                                      : 100
                                patchElement(selected.id, {
                                  [key]: Math.max(min, Math.min(max, Number(e.target.value))),
                                })
                              }}
                            />
                          </Control>
                        ))}
                      </div>
                      <label className="flex items-start gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={selected.visible}
                          onChange={(e) => patchElement(selected.id, { visible: e.target.checked })}
                        />
                        <span>
                          Mostrar al imprimir
                          <span className="block text-xs text-slate-500 mt-1">
                            Ocultarlo no elimina el dato del registro.
                          </span>
                        </span>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() => {
                            commit({
                              ...draft,
                              [side]: {
                                ...draft[side],
                                elements: [
                                  ...draft[side].elements.filter((e) => e.id !== selected.id),
                                  selected,
                                ],
                              },
                            })
                          }}
                        >
                          Traer al frente
                        </Button>
                        {draft[side].background && (
                          <Button variant="outline" onClick={() => void cleanBackground(selected)}>Limpiar fondo de esta zona</Button>
                        )}
                        <Button variant="outline" onClick={() => setSelectedId(null)}>
                          Editar fondo
                        </Button>
                        <Button variant="destructive" onClick={removeElement}>
                          Eliminar elemento
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <Control label="Orientación de ambas caras">
                        <select
                          className={inputStyle}
                          value={draft.orientation}
                          onChange={(e) =>
                            commit({ ...draft, orientation: e.target.value as DesignDocument["orientation"] })
                          }
                        >
                          <option value="horizontal">Horizontal · 86 × 54 mm</option>
                          <option value="vertical">Vertical · 54 × 86 mm</option>
                        </select>
                      </Control>
                      <Control
                        label={`Importar imagen del ${side === "front" ? "frente" : "reverso"}`}
                        help="PNG, JPG o WebP. El sistema estima el recorte, conserva el arte y prepara los campos que detecta."
                      >
                        <input
                          className="block w-full text-sm"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => {
                            void uploadBackground(e.target.files?.[0])
                            e.target.value = ""
                          }}
                        />
                      </Control>
                      {uploading && (
                        <p role="status" className="text-sm">
                          Analizando la imagen en el servidor local…
                        </p>
                      )}
                      {draft[side].background && (
                        <Button
                          variant="outline"
                          onClick={() => commit({ ...draft, [side]: { ...draft[side], background: "" } })}
                        >
                          Quitar imagen base
                        </Button>
                      )}
                      {currentSource && (
                        <Button variant="outline" onClick={() => {
                          setError("")
                          setCropEditor({ side, crop: currentSource.crop })
                        }}>
                          Ajustar recorte
                        </Button>
                      )}
                    </>
                  )}
                </aside>
              </div>
            )}
            {tab === "fields" && (
              <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
                <h2 className="text-xl font-semibold">Qué datos se solicitarán al emitir o renovar</h2>
                <p className="text-sm text-slate-600 mt-2 mb-5 max-w-3xl">
                  Agrega los datos que necesites y cambia sus nombres. Para ocultar uno solo al imprimir,
                  desmarca «Mostrar al imprimir» en su elemento del diseño. Retirarlo del formulario conserva
                  los valores de registros anteriores.
                </p>
                <div className="flex flex-wrap gap-3 items-end pb-6 border-b">
                  <div className="flex-1">
                    <Control label="Nombre del nuevo dato">
                      <input
                        className={inputStyle}
                        maxLength={80}
                        placeholder="Ej. Número de empleado"
                        value={newFieldLabel}
                        onChange={(e) => setNewFieldLabel(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault()
                            addField()
                          }
                        }}
                      />
                    </Control>
                  </div>
                  <Button onClick={addField} className="bg-red-700 hover:bg-red-800">
                    Agregar dato
                  </Button>
                </div>
                {pendingFields.length > 0 && (
                  <div className="rounded-md bg-amber-50 px-4 py-3 mt-4 text-sm">
                    <h3 className="font-semibold">Campos extra pendientes</h3>
                    <p>Se registrarán al guardar y aplicar el diseño.</p>
                    <ul className="list-disc pl-5 mt-1">
                      {pendingFields.map((field) => <li key={field.id}>{field.label}</li>)}
                    </ul>
                  </div>
                )}
                <div className="divide-y">
                  {draft.fields.map((field) => (
                    <div
                      key={field.id}
                      className={`py-5 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_150px_130px_150px] gap-4 items-end ${!field.enabled ? "opacity-60" : ""}`}
                    >
                      <Control label="Nombre del dato">
                        <input
                          className={inputStyle}
                          value={field.label}
                          maxLength={80}
                          onChange={(e) => updateFieldLabel(field.id, e.target.value)}
                          onBlur={(e) => updateFieldLabel(field.id, e.target.value, true)}
                        />
                      </Control>
                      <Control label="Tipo de dato">
                        <select
                          className={inputStyle}
                          value={field.type}
                          disabled={!field.id.startsWith("extra_")}
                          onChange={(e) =>
                            commit({
                              ...draft,
                              fields: draft.fields.map((f) =>
                                f.id === field.id
                                  ? { ...f, type: e.target.value as "text" | "number" | "date" }
                                  : f,
                              ),
                            })
                          }
                        >
                          <option value="text">Texto</option>
                          <option value="number">Número</option>
                          <option value="date">Fecha</option>
                        </select>
                      </Control>
                      <label className="text-sm flex gap-2 items-center py-2">
                        <input
                          type="checkbox"
                          checked={field.required}
                          disabled={coreFields.includes(field.id) || !field.enabled}
                          onChange={(e) =>
                            commit({
                              ...draft,
                              fields: draft.fields.map((f) =>
                                f.id === field.id ? { ...f, required: e.target.checked } : f,
                              ),
                            })
                          }
                        />
                        Obligatorio
                      </label>
                      {coreFields.includes(field.id) ? (
                        <p className="text-xs text-slate-500 pb-2">Dato mínimo del registro</p>
                      ) : field.enabled ? (
                        <Button variant="outline" onClick={() => removeField(field.id)}>
                          Retirar dato
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          onClick={() =>
                            commit({
                              ...draft,
                              fields: draft.fields.map((f) =>
                                f.id === field.id ? { ...f, enabled: true } : f,
                              ),
                            })
                          }
                        >
                          Volver a solicitar
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </fieldset>
          {cropEditor && sources[cropEditor.side] && (
            <CredentialImageCrop
              source={sources[cropEditor.side]!.source}
              crop={cropEditor.crop}
              busy={uploading}
              error={error}
              onChange={(crop) => setCropEditor({ ...cropEditor, crop })}
              onApply={(recognize) => void applyCrop(recognize)}
              onClose={() => setCropEditor(null)}
            />
          )}
            </>
          )}
          {needsImport && uploading && <p role="status" className="text-sm text-slate-600">Preparando diseño…</p>}
        </DialogContent>
      </Dialog>
      <Dialog open={confirmSave} onOpenChange={(open) => { if (!open && !busy) setConfirmSave(false) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Guardar y aplicar ambas caras</DialogTitle>
            <DialogDescription>Se creará una versión y se aplicará a las próximas emisiones y renovaciones.</DialogDescription>
          </DialogHeader>
          {pendingFields.length > 0 && <p className="text-sm">Campos extra a confirmar: {pendingFields.map((field) => field.label).join(", ")}.</p>}
          {error && <p role="alert" className="text-sm text-red-800 bg-red-50 rounded p-3">{error}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="outline" disabled={busy} onClick={() => setConfirmSave(false)}>Cancelar</Button>
            <Button disabled={busy} className="bg-red-700 hover:bg-red-800" onClick={() => void save()}>
              {busy ? "Guardando…" : "Guardar y aplicar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={activationTarget !== null} onOpenChange={(open) => { if (!open && !busy) setActivationTarget(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Aplicar esta versión</DialogTitle>
            <DialogDescription>Se usará «{activationTarget?.name}» en las próximas emisiones y renovaciones.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="outline" disabled={busy} onClick={() => setActivationTarget(null)}>Cancelar</Button>
            <Button disabled={busy} className="bg-red-700 hover:bg-red-800" onClick={() => void activate()}>
              {busy ? "Aplicando…" : "Aplicar esta versión"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  )
}
