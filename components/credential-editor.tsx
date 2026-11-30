"use client"

import type React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import { DocumentArrowUpIcon, PhotoIcon, PlusIcon, ShieldCheckIcon, TrashIcon, UserIcon } from "@heroicons/react/24/outline"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { CredentialData } from "@/components/credential-designer"
import {
  areaKey, captureFieldLabel, captureFieldSection, isCaptureField, legacyCaptureFields, valueForField,
  type CredentialSection, type DesignDocument, type DesignField,
} from "@/lib/credential-designs"
import { DebouncedSearchInput } from "@/components/debounced-search-input"

interface CredentialEditorProps {
  design?: DesignDocument
  activeSection: CredentialSection
  data: CredentialData
  onUpdate: (field: keyof CredentialData, value: string | boolean | number | null) => void
  onUpdateCustom: (id: string, value: string) => void
  areaColors: Record<string, string>
  onSectionChange: (section: CredentialSection) => void
}

interface CSVData {
  id?: string
  nombre?: string
  curp?: string
  nss?: string
  fecha?: string
  contacto_emergencia?: string
  parentesco?: string
  telefono?: string
  tipo_sangre?: string
  alergias?: string
  miembro_desde?: string
}

export function CredentialEditor({ data, design, activeSection, onUpdate, onUpdateCustom, areaColors, onSectionChange }: CredentialEditorProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const csvInputRef = useRef<HTMLInputElement>(null)
  const [customAreas, setCustomAreas] = useState<Record<string, string>>({})
  const [newAreaName, setNewAreaName] = useState("")
  const [newAreaColor, setNewAreaColor] = useState("#dc2626")
  const [isAddingArea, setIsAddingArea] = useState(false)
  const [csvData, setCsvData] = useState<CSVData[]>([])
  const [filteredCsvData, setFilteredCsvData] = useState<CSVData[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [sortOrder, setSortOrder] = useState<"reciente" | "antiguo">("reciente")
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false)
  const [selectedRow, setSelectedRow] = useState<number | null>(null)

  const [photoError, setPhotoError] = useState("")
  const databaseAreas = new Set(Object.keys(areaColors).map(areaKey))
  const allAreas = { ...areaColors, ...Object.fromEntries(
    Object.entries(customAreas).filter(([name]) => !databaseAreas.has(areaKey(name))),
  ) }
  const selectedArea = Object.keys(allAreas).find((name) => areaKey(name) === areaKey(data.area)) || data.area
  const enabledFields = design?.fields.filter(isCaptureField) || []
  const fieldMap = new Map(enabledFields.map((field) => [field.id, field]))
  const show = (id: string) => !design || fieldMap.has(id)
  const fieldInput = (id: string) => ({ id: `credential-${id}`, required: fieldMap.get(id)?.required })
  const label = (id: string) => {
    const required = design ? fieldMap.get(id)?.required : ["name", "photo", "area"].includes(id)
    return `${captureFieldLabel(id, fieldMap.get(id))}${required ? " *" : ""}`
  }
  const additionalFields = design ? enabledFields.filter((field) =>
    !Object.hasOwn(legacyCaptureFields, field.id) && captureFieldSection(design, field.id) === activeSection,
  ) : []
  const retainedFields = design && activeSection === "personal" ? Object.entries(data.customFields || {}).filter(
    ([key, value]) => key.startsWith("extra_") && value && !fieldMap.has(key),
  ) : []

  useEffect(() => {
    loadCustomAreas()
  }, [])

  useEffect(() => {
    if (!isImportDialogOpen) {
      return
    }

    const timer = setTimeout(() => {
      const normalizedSearchTerm = searchTerm.trim().toLowerCase()
      const indexedRows = csvData.map((row, originalIndex) => ({ row, originalIndex }))

      const filteredRows = normalizedSearchTerm
        ? indexedRows.filter(({ row }) => {
            const searchableValues = [row.id, row.nombre, row.curp, row.nss]
            return searchableValues.some((value) => value?.toLowerCase().includes(normalizedSearchTerm))
          })
        : indexedRows

      filteredRows.sort((left, right) => {
        const leftDate = parseDateValue(left.row.fecha ?? left.row.miembro_desde)
        const rightDate = parseDateValue(right.row.fecha ?? right.row.miembro_desde)

        if (Number.isNaN(leftDate) && Number.isNaN(rightDate)) {
          return left.originalIndex - right.originalIndex
        }

        if (Number.isNaN(leftDate)) {
          return sortOrder === "reciente" ? 1 : -1
        }

        if (Number.isNaN(rightDate)) {
          return sortOrder === "reciente" ? -1 : 1
        }

        if (leftDate === rightDate) {
          return left.originalIndex - right.originalIndex
        }

        return sortOrder === "reciente" ? rightDate - leftDate : leftDate - rightDate
      })

      setFilteredCsvData(filteredRows.map(({ row }) => row))
      setSelectedRow(null)
    }, 1000)

    return () => clearTimeout(timer)
  }, [csvData, isImportDialogOpen, searchTerm, sortOrder])

  const loadCustomAreas = async () => {
    try {
      const savedAreas = localStorage.getItem("customAreas")
      if (savedAreas) {
        setCustomAreas(JSON.parse(savedAreas))
      }
    } catch (error) {
      console.error("Error al cargar áreas personalizadas desde localStorage:", error)
    }
  }

  const parseDateValue = (value?: string) => {
    if (!value) {
      return Number.NaN
    }

    const directDate = new Date(value).getTime()
    if (!Number.isNaN(directDate)) {
      return directDate
    }

    const normalizedDate = value.replace(/^(\d{2})[/-](\d{2})[/-](\d{4})$/, "$3-$2-$1")
    const fallbackDate = new Date(normalizedDate).getTime()
    return Number.isNaN(fallbackDate) ? Number.NaN : fallbackDate
  }

  const resetImportDialogState = () => {
    setCsvData([])
    setFilteredCsvData([])
    setSearchTerm("")
    setSortOrder("reciente")
    setSelectedRow(null)
  }

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    setPhotoError("")
    if (design && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024)) {
      setPhotoError("Usa una fotografía JPG, PNG o WebP de hasta 8 MB.")
      return
    }
    const reader = new FileReader()
    reader.onload = () => onUpdate("photo", String(reader.result))
    reader.onerror = () => setPhotoError("No se pudo leer la fotografía.")
    reader.readAsDataURL(file)
  }

  const handleCSVUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file && file.type === "text/csv") {
      const reader = new FileReader()
      reader.onload = (e) => {
        const csvText = e.target?.result as string
        parseCSV(csvText)
      }
      reader.readAsText(file)
    } else {
      alert("Por favor, selecciona un archivo CSV válido.")
    }
  }

  const handleDebouncedSearchChange = useCallback((value: string) => {
    setSearchTerm(value)
  }, [])

  const normalizeHeader = (value: string) =>
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[¿?¡!.,;:]/g, "")
      .toLowerCase()

  const parseCSV = (csvText: string) => {
    const lines = csvText.split("\n").filter((line) => line.trim() !== "")
    if (lines.length < 2) {
      alert("El archivo CSV debe tener al menos una fila de encabezados y una fila de datos.")
      return
    }

    const headers = lines[0].split(",").map((header) => normalizeHeader(header.trim()))
    const rows = lines.slice(1)

    const parsedData: CSVData[] = rows.map((row) => {
      const values = row.split(",").map((value) => value.trim().replace(/"/g, ""))
      const rowData: CSVData = {}

      headers.forEach((header, index) => {
        const value = values[index] || ""

        if (header.includes("id") && !header.includes("curp") && !header.includes("nss")) {
          rowData.id = value.toUpperCase()
        } else if (header.includes("nombre") || header.includes("name")) {
          rowData.nombre = value.toUpperCase()
        } else if (header.includes("curp")) {
          rowData.curp = value.toUpperCase()
        } else if (header.includes("nss")) {
          rowData.nss = value.toUpperCase()
        } else if (
          header.includes("timestamp") ||
          header.includes("marca de tiempo") ||
          header.includes("fecha") ||
          header.includes("date") ||
          header.includes("created at")
        ) {
          rowData.fecha = value
        } else if (header.includes("contacto") || header.includes("emergencia") || header.includes("emergency")) {
          rowData.contacto_emergencia = value.toUpperCase()
        } else if (header.includes("parentesco") || header.includes("relationship") || header.includes("relacion")) {
          rowData.parentesco = value.toUpperCase()
        } else if (header.includes("telefono") || header.includes("teléfono") || header.includes("phone")) {
          rowData.telefono = value.replace(/\D/g, "")
        } else if (header.includes("sangre") || header.includes("blood")) {
          rowData.tipo_sangre = value.toUpperCase()
        } else if (header.includes("alergia") || header.includes("allergy")) {
          rowData.alergias = value.toUpperCase()
        } else if (
          header.includes("desde que ano eres miembro de la cruz roja") ||
          header.includes("desde que ano eres miembro") ||
          header.includes("desde que ano eres miembro de cruz roja") ||
          header.includes("desde que ano eres miembro de la cruz roja") ||
          header.includes("desde cuando eres miembro de la cruz roja") ||
          header.includes("miembro desde")
        ) {
          rowData.miembro_desde = value.replace(/\D/g, "")
        }
      })

      return rowData
    })

    setCsvData(parsedData)
    setFilteredCsvData(parsedData)
    setSearchTerm("")
    setSortOrder("reciente")
    setSelectedRow(null)
    setIsImportDialogOpen(true)
  }

  const applyCSVData = (rowIndex: number) => {
    const selectedData = filteredCsvData[rowIndex]
    if (!selectedData) {
      return
    }

    if (selectedData.nombre && show("name")) onUpdate("name", selectedData.nombre)
    if (selectedData.contacto_emergencia && show("emergencyContact")) onUpdate("emergencyContact", selectedData.contacto_emergencia)
    if (selectedData.parentesco && show("parentesco")) onUpdate("parentesco", selectedData.parentesco)
    if (selectedData.telefono && show("telefono")) onUpdate("telefono", selectedData.telefono)
    if (selectedData.tipo_sangre && show("tipoSangre")) onUpdate("tipoSangre", selectedData.tipo_sangre)
    if (selectedData.alergias && show("alergias")) onUpdate("alergias", selectedData.alergias)
    if (selectedData.curp && show("curp")) onUpdate("curp", selectedData.curp)
    if (selectedData.miembro_desde && show("miembroDesde")) onUpdate("miembroDesde", selectedData.miembro_desde)

    setIsImportDialogOpen(false)
    setCsvData([])
    setFilteredCsvData([])
    setSearchTerm("")
    setSortOrder("reciente")
    setSelectedRow(null)

    if (csvInputRef.current) {
      csvInputRef.current.value = ""
    }
  }

  const clearField = (field: keyof CredentialData) => {
    if (field === "photo") {
      onUpdate(field, "/placeholder.svg?height=200&width=200")
    } else if (field === "credentialId") {
      onUpdate(field, null)
    } else {
      onUpdate(field, "")
    }
  }

  const handleAreaChange = (areaName: string) => {
    onUpdate("area", areaName)
    onUpdate("areaColor", allAreas[areaName] || "#dc2626")
  }

  const handleAreaNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const char = e.key
    if (char.length === 1 && !/[A-ZÁÉÍÓÚÑÜa-záéíóúñü\s]/.test(char)) {
      e.preventDefault()
    }
  }

  const handleAreaNameChange = (value: string) => {
    setNewAreaName(value.replace(/[^A-ZÁÉÍÓÚÑÜa-záéíóúñü\s]/g, "").toUpperCase())
  }

  const addCustomArea = async () => {
    if (newAreaName.trim() && !Object.keys(allAreas).some((name) => areaKey(name) === areaKey(newAreaName))) {
      const areaNameUpper = newAreaName.trim().toUpperCase()

      try {
        const newAreas = { ...customAreas, [areaNameUpper]: newAreaColor }
        setCustomAreas(newAreas)
        localStorage.setItem("customAreas", JSON.stringify(newAreas))
        onUpdate("area", areaNameUpper)
        onUpdate("areaColor", newAreaColor)
        setNewAreaName("")
        setNewAreaColor("#dc2626")
        setIsAddingArea(false)
      } catch (error) {
        console.error("Error al agregar área personalizada:", error)
        const newAreas = { ...customAreas, [areaNameUpper]: newAreaColor }
        setCustomAreas(newAreas)

        try {
          localStorage.setItem("customAreas", JSON.stringify(newAreas))
        } catch (storageError) {
          console.error("Error al guardar en localStorage:", storageError)
        }

        onUpdate("area", areaNameUpper)
        onUpdate("areaColor", newAreaColor)
        setNewAreaName("")
        setNewAreaColor("#dc2626")
        setIsAddingArea(false)
      }
    }
  }

  const handleLettersOnly = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const char = e.key
    if (char.length === 1 && !/[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s]/.test(char)) {
      e.preventDefault()
    }
  }

  const handleNumbersOnly = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const char = e.key
    if (char.length === 1 && !/[0-9]/.test(char)) {
      e.preventDefault()
    }
  }

  const handleLettersChange = (field: keyof CredentialData, value: string) => {
    const filteredValue = value.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s]/g, "")
    onUpdate(field, design ? value : filteredValue.toUpperCase())
  }

  const handleNumbersChange = (field: keyof CredentialData, value: string) => {
    const filteredValue = value.replace(/[^0-9]/g, "")
    onUpdate(field, design ? value : filteredValue)
  }

  const bloodTypes = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]
  const parentescoOptions = ["MADRE", "PADRE", "HERMANO/A", "ESPOSO/A", "HIJO/A", "OTRO"]

  const renderAdditionalField = (field: DesignField) => {
    const value = valueForField(data, field.id)
    const update = (input: string) => {
      if (field.id === "email") onUpdate(field.id, input)
      else onUpdateCustom(field.id, input)
    }
    return (
      <div className="space-y-2" key={field.id}>
        <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput(field.id).id}>{label(field.id)}</label>
        <div className="relative">
          <Input
            {...fieldInput(field.id)}
            type={field.id === "email" ? "email" : field.type}
            step={field.type === "number" ? "any" : undefined}
            maxLength={field.id.startsWith("extra_") ? 2500 : 255}
            value={value}
            onChange={(event) => update(event.target.value)}
            className={field.type === "text" ? "pr-10" : undefined}
          />
          {value && field.type === "text" && (
            <button type="button" onClick={() => update("")} aria-label={`Limpiar ${field.label}`}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500">
              <TrashIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-1">
        <div className="flex">
          <button
            type="button"
            aria-pressed={activeSection === "personal"}
            onClick={() => onSectionChange("personal")}
            className={`flex-1 flex items-center justify-center px-4 py-3 rounded-lg text-sm font-medium transition-all ${
              activeSection === "personal"
                ? "bg-red-50 text-red-700 border border-red-200"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <UserIcon className="h-4 w-4 mr-2" />
            Información Personal
          </button>
          <button
            type="button"
            aria-pressed={activeSection === "emergency"}
            onClick={() => onSectionChange("emergency")}
            className={`flex-1 flex items-center justify-center px-4 py-3 rounded-lg text-sm font-medium transition-all ${
              activeSection === "emergency"
                ? "bg-red-50 text-red-700 border border-red-200"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            <ShieldCheckIcon className="h-4 w-4 mr-2" />
            Emergencias
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200">
        {activeSection === "personal" && (
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
              <h3 className="text-lg font-semibold text-slate-900">Información Personal</h3>
              <Button
                variant="outline"
                size="sm"
                onClick={() => csvInputRef.current?.click()}
                className="bg-green-50 text-green-700 border-green-200 hover:bg-green-100"
              >
                <DocumentArrowUpIcon className="h-4 w-4 mr-2" />
                Importar Respuestas
              </Button>
              <input ref={csvInputRef} type="file" accept=".csv" onChange={handleCSVUpload} className="hidden" />
            </div>

            <Dialog
              open={isImportDialogOpen}
              onOpenChange={(open) => {
                setIsImportDialogOpen(open)
                if (!open) {
                  resetImportDialogState()
                }
              }}
            >
              <DialogContent className="w-[calc(100vw-1.5rem)] max-w-4xl max-h-[92vh] md:max-h-[60vh] p-0 overflow-hidden flex flex-col">
                <DialogHeader className="px-4 pt-5 pb-2 sm:px-6 sm:pt-6 sm:pb-3 border-b">
                  <DialogTitle className="text-center sm:text-left">Seleccionar Datos a Importar</DialogTitle>
                </DialogHeader>

                <div className="px-4 sm:px-6">
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 sm:p-5">
                    <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
                    <DebouncedSearchInput
                      placeholder="Buscar por ID, nombre, CURP o NSS"
                      //debounceTime={200}debounceTime={300}
                      onDebouncedChange={handleDebouncedSearchChange}
                      initialValue={searchTerm}
                    />
                    <div className="w-full sm:w-auto flex gap-3">
                      <select
                        value={sortOrder}
                        onChange={(e) => setSortOrder(e.target.value as "reciente" | "antiguo")}
                        className="w-full sm:w-auto px-4 py-2 border border-gray-300 rounded-lg focus:border-red-500 focus:ring-red-500 text-sm bg-white min-w-[180px]"
                      >
                        <option value="reciente">Más reciente primero</option>
                        <option value="antiguo">Más antiguo primero</option>
                      </select>
                    </div>
                  </div>
                </div>
                </div>

                <p className="px-4 sm:px-6 text-sm text-slate-600">
                  Se encontraron {filteredCsvData.length} registros. Selecciona uno para importar:
                </p>

                <div className="px-4 sm:px-6 pb-4 sm:pb-6 space-y-2 flex-1 min-h-0 overflow-y-auto">
                  {filteredCsvData.map((row, index) => (
                    <div
                      key={`${row.id ?? row.curp ?? row.nss ?? "row"}-${index}`}
                      className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                        selectedRow === index ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:border-slate-300"
                      }`}
                      onClick={() => setSelectedRow(index)}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 text-sm">
                        <div>
                          <strong>Nombre:</strong> {row.nombre || "N/A"}
                        </div>
                        <div>
                          <strong>Contacto:</strong> {row.contacto_emergencia || "N/A"}
                        </div>
                        <div>
                          <strong>Parentesco:</strong> {row.parentesco || "N/A"}
                        </div>
                        <div>
                          <strong>Teléfono:</strong> {row.telefono || "N/A"}
                        </div>
                        <div>
                          <strong>Tipo Sangre:</strong> {row.tipo_sangre || "N/A"}
                        </div>
                        <div>
                          <strong>Alergias:</strong> {row.alergias || "N/A"}
                        </div>
                        <div>
                          <strong>CURP o NSS:</strong> {row.curp || row.nss || "N/A"}
                        </div>
                        <div>
                          <strong>Miembro Desde:</strong> {row.miembro_desde || "N/A"}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="px-4 sm:px-6 py-3 border-t bg-white/95 backdrop-blur-sm sticky bottom-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto"
                    onClick={() => {
                      setIsImportDialogOpen(false)
                      resetImportDialogState()
                    }}
                  >
                    Cancelar
                  </Button>
                  <Button
                    className="w-full sm:w-auto"
                    onClick={() => selectedRow !== null && applyCSVData(selectedRow)}
                    disabled={selectedRow === null}
                  >
                    Importar Seleccionado
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            {show("name") && (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("name").id}>{label("name")}</label>
                <div className="relative">
                  <Input
                    {...fieldInput("name")}
                    value={data.name}
                    onChange={(e) => handleLettersChange("name", e.target.value)}
                    onKeyDown={design ? undefined : handleLettersOnly}
                    className="pr-10 text-base font-medium"
                    placeholder="NOMBRE APELLIDO"
                    maxLength={design ? 255 : 20}
                  />
                  {data.name && (
                    <button
                      onClick={() => clearField("name")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {show("photo") && (
              <div className="space-y-3">
                <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("photo").id}>{label("photo")}</label>
                <div className="flex items-start space-x-4">
                  <div className="flex-shrink-0">
                    {data.photo && !data.photo.startsWith("/placeholder") ? (
                      <div className="relative group">
                        <img
                          src={data.photo || "/placeholder.svg"}
                          alt="Preview"
                          className="w-20 h-20 rounded-lg object-cover border-2 border-slate-200"
                        />
                        <button
                          onClick={() => clearField("photo")}
                          className="absolute -top-2 -right-2 w-6 h-6 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                        >
                          <TrashIcon className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-20 h-20 rounded-lg border-2 border-dashed border-slate-300 flex items-center justify-center bg-slate-50">
                        <PhotoIcon className="h-8 w-8 text-slate-400" />
                      </div>
                    )}
                  </div>
                  <div className="flex-1">
                    <Button onClick={() => fileInputRef.current?.click()} variant="outline" className="w-full mb-2">
                      <PlusIcon className="h-4 w-4 mr-2" />
                      {data.photo && !data.photo.startsWith("/placeholder") ? "Cambiar Foto" : "Subir Foto"}
                    </Button>
                    <p className="text-xs text-slate-500">Formatos: JPG, PNG{design && ", WebP"}.</p>
                    {photoError && <p role="alert" className="text-xs text-red-700">{photoError}</p>}
                    <input id={fieldInput("photo").id} ref={fileInputRef} type="file" accept={design ? "image/jpeg,image/png,image/webp" : "image/*"} onChange={handleFileUpload} className="hidden" />
                  </div>
                </div>
              </div>
            )}

            {show("area") && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("area").id}>{label("area")}</label>
                  <Dialog open={isAddingArea} onOpenChange={setIsAddingArea}>
                    <DialogTrigger asChild>
                      <Button variant="outline" size="sm">
                        <PlusIcon className="h-4 w-4 mr-1" />
                        Agregar Área
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Agregar Nueva Área</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-4">
                        <div>
                          <label htmlFor="newAreaName" className="block text-sm font-medium text-slate-700">
                            Nombre del Área
                          </label>
                          <Input
                            id="newAreaName"
                            value={newAreaName}
                            onChange={(e) => handleAreaNameChange(e.target.value)}
                            onKeyDown={handleAreaNameKeyDown}
                            placeholder="Ej: PSICOLOGÍA"
                            maxLength={24}
                            className="uppercase"
                          />
                        </div>
                        <div>
                          <label htmlFor="newAreaColor" className="block text-sm font-medium text-slate-700">
                            Color del Área
                          </label>
                          <div className="flex items-center space-x-2">
                            <input
                              id="newAreaColor"
                              type="color"
                              value={newAreaColor}
                              onChange={(e) => setNewAreaColor(e.target.value)}
                              className="w-16 h-10 rounded border border-slate-300 cursor-pointer"
                            />
                            <Input
                              value={newAreaColor}
                              onChange={(e) => setNewAreaColor(e.target.value)}
                              placeholder="#dc2626"
                              className="flex-1"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end space-x-2">
                          <Button variant="outline" onClick={() => setIsAddingArea(false)}>
                            Cancelar
                          </Button>
                          <Button onClick={addCustomArea} disabled={!newAreaName.trim()}>
                            Agregar
                          </Button>
                        </div>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
                <select
                  {...fieldInput("area")}
                  value={selectedArea}
                  onChange={(e) => handleAreaChange(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500 text-sm"
                >
                  {selectedArea && !Object.hasOwn(allAreas, selectedArea) && <option value={selectedArea}>{selectedArea}</option>}
                  {Object.keys(allAreas).map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
                <div className="flex items-center space-x-2 mt-2">
                  <div className="w-4 h-4 rounded border border-slate-300" style={{ backgroundColor: data.areaColor }} />
                  <span className="text-xs text-slate-500">Color del área: {data.areaColor}</span>
                </div>
              </div>
            )}

            {show("vigencia") && (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("vigencia").id}>{label("vigencia")}</label>
                <div className="relative">
                  <Input
                    {...fieldInput("vigencia")}
                    value={data.vigencia}
                    onChange={(e) => handleNumbersChange("vigencia", e.target.value)}
                    onKeyDown={design ? undefined : handleNumbersOnly}
                    placeholder="2026"
                    inputMode="numeric"
                  />
                  {data.vigencia && (
                    <button
                      onClick={() => clearField("vigencia")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
            {additionalFields.map(renderAdditionalField)}
            {retainedFields.length > 0 && (
              <details className="text-sm text-slate-600">
                <summary className="cursor-pointer">Datos conservados de diseños anteriores</summary>
                {retainedFields.map(([id, value]) => (
                  <p key={id} className="mt-2 break-words">{data.designVersion?.document.fields.find((field) => field.id === id)?.label ?? id}: {value}</p>
                ))}
              </details>
            )}
          </div>
        )}

        {activeSection === "emergency" && (
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-900">Emergencias</h3>
            </div>

            {show("miembroDesde") && (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("miembroDesde").id}>{label("miembroDesde")}</label>
                <div className="relative">
                  <Input
                    {...fieldInput("miembroDesde")}
                    value={data.miembroDesde}
                    onChange={(e) => handleNumbersChange("miembroDesde", e.target.value)}
                    onKeyDown={design ? undefined : handleNumbersOnly}
                    placeholder="Año de inicio (ej. 2010)"
                    inputMode="numeric"
                    maxLength={design ? 255 : 4}
                  />
                  {data.miembroDesde && (
                    <button
                      onClick={() => clearField("miembroDesde")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {(show("emergencyContact") || show("parentesco")) && (
              <div className={`grid grid-cols-1 gap-4 ${show("emergencyContact") && show("parentesco") ? "md:grid-cols-2" : ""}`}>
                {show("emergencyContact") && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("emergencyContact").id}>{label("emergencyContact")}</label>
                    <div className="relative">
                      <Input
                        {...fieldInput("emergencyContact")}
                        value={data.emergencyContact}
                        onChange={(e) => handleLettersChange("emergencyContact", e.target.value)}
                        onKeyDown={design ? undefined : handleLettersOnly}
                        placeholder="NOMBRE DEL CONTACTO"
                        maxLength={design ? 255 : 20}
                      />
                      {data.emergencyContact && (
                        <button
                          onClick={() => clearField("emergencyContact")}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {show("parentesco") && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("parentesco").id}>{label("parentesco")}</label>
                    <select
                      {...fieldInput("parentesco")}
                      value={data.parentesco}
                      onChange={(e) => onUpdate("parentesco", e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500 text-sm"
                    >
                      <option value="">Seleccionar...</option>
                      {data.parentesco && !parentescoOptions.includes(data.parentesco) && <option value={data.parentesco}>{data.parentesco}</option>}
                      {parentescoOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {(show("telefono") || show("tipoSangre")) && (
              <div className={`grid grid-cols-1 gap-4 ${show("telefono") && show("tipoSangre") ? "md:grid-cols-2" : ""}`}>
                {show("telefono") && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("telefono").id}>{label("telefono")}</label>
                    <div className="relative">
                      <Input
                        {...fieldInput("telefono")}
                        value={data.telefono}
                        onChange={(e) => handleNumbersChange("telefono", e.target.value)}
                        onKeyDown={design ? undefined : handleNumbersOnly}
                        placeholder="10 dígitos"
                        maxLength={design ? 50 : 10}
                        inputMode="numeric"
                      />
                      {data.telefono && (
                        <button
                          onClick={() => clearField("telefono")}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                        >
                          <TrashIcon className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {show("tipoSangre") && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("tipoSangre").id}>{label("tipoSangre")}</label>
                    <select
                      {...fieldInput("tipoSangre")}
                      value={data.tipoSangre}
                      onChange={(e) => onUpdate("tipoSangre", e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500 text-sm"
                    >
                      {(!data.tipoSangre || !bloodTypes.includes(data.tipoSangre)) && (
                        <option value={data.tipoSangre}>{data.tipoSangre || "Seleccionar..."}</option>
                      )}
                      {bloodTypes.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {show("alergias") && (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("alergias").id}>{label("alergias")}</label>
                <div className="relative">
                  <Input
                    {...fieldInput("alergias")}
                    value={data.alergias}
                    onChange={(e) => handleLettersChange("alergias", e.target.value)}
                    onKeyDown={design ? undefined : handleLettersOnly}
                    placeholder="NINGUNA o especificar alergias"
                    maxLength={design ? 255 : 20}
                  />
                  {data.alergias && (
                    <button
                      onClick={() => clearField("alergias")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {show("curp") && (
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700" htmlFor={fieldInput("curp").id}>{label("curp")}</label>
                <div className="relative flex-1">
                  <Input
                    {...fieldInput("curp")}
                    value={data.curp}
                    onChange={(e) => onUpdate("curp", e.target.value.toUpperCase())}
                    placeholder="11 a 18 caracteres"
                    maxLength={18}
                  />
                  {data.curp && (
                    <button
                      onClick={() => clearField("curp")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 transition-colors"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
            {additionalFields.map(renderAdditionalField)}
            {design && !enabledFields.some((field) => captureFieldSection(design, field.id) === "emergency") && (
              <p className="text-sm text-slate-500">Este diseño no solicita datos de emergencia.</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
