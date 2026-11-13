"use client"

import React from "react"
import type { CredentialData } from "@/components/credential-designer"
import {
  TopAccentBar,
  RedCrossIcon,
  MiniQrCode,
  formatCredentialId,
} from "@/components/credential-helpers"

interface CredentialFrontProps {
  data: CredentialData
  areaBlockWidth?: number
}

export function CredentialFront({ data }: CredentialFrontProps) {
  const hasPhoto = Boolean(
    data.photo &&
      data.photo.trim() !== "" &&
      !data.photo.includes("placeholder.svg") &&
      !data.photo.includes("placeholder.jpg")
  )

  const displayName = data.name?.trim() ? data.name : "NOMBRE"
  const displayArea = data.area?.trim() ? data.area : "ÁREA"
  const displayId = data.credentialId ? formatCredentialId(data.credentialId) : "N/A"
  const displaySangre = data.tipoSangre?.trim() ? data.tipoSangre : "N/A"

  return (
    <div className="w-[340px] h-[540px] bg-white relative overflow-hidden rounded-[22px] border border-slate-200/90 shadow-sm font-sans select-none flex flex-col justify-between">
      {/* Barra superior institucional diagonal (rojo + turquesa + rojo) */}
      <TopAccentBar />

      {/* Badge de Vigencia superior derecho (Información Personal) */}
      <div className="absolute top-[14px] right-[16px] z-10 bg-[#10223d] text-white text-[9.5px] font-extrabold px-3 py-[2px] rounded-full uppercase tracking-wider shadow-xs">
        VIGENCIA {data.vigencia || "2026"}
      </div>

      {/* Contenido Principal con distribución vertical equilibrada */}
      <div className="pt-9 px-4 flex-1 flex flex-col justify-between">
        {/* Cabecera institucional */}
        <div className="text-center pt-0 pb-1">
          <h1 className="text-[#10223d] font-black text-[16px] tracking-wide leading-tight uppercase">
            CRUZ ROJA MEXICANA
          </h1>
          <h2 className="text-[#10223d] font-extrabold text-[14.5px] tracking-wide leading-tight uppercase mt-0.5">
            {data.delegation || "DELEGACIÓN CANCÚN"}
          </h2>
        </div>

        {/* Sección de Fotografía + Logo Institucional */}
        <div className="mt-3 flex items-center justify-between px-2">
          {/* Fotografía de la persona o marco con texto FOTO cuando no hay foto */}
          <div className="relative flex-shrink-0">
            <div className="w-[140px] h-[170px] rounded-2xl border-[3px] border-[#38bdf8] overflow-hidden bg-gray-50 shadow-xs flex items-center justify-center">
              {hasPhoto ? (
                <img
                  src={data.photo}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gray-50">
                  <span className="text-slate-400 text-sm font-bold tracking-wider">FOTO</span>
                </div>
              )}
            </div>

            {/* Badge SER MEJORES superpuesto */}
            <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 z-20 bg-[#d72b2b] text-white text-[11px] font-black px-4 py-[3px] rounded-full uppercase tracking-wider shadow-md whitespace-nowrap">
              SER MEJORES
            </div>
          </div>

          {/* Bloque del logo derecho */}
          <div className="flex-1 pl-4 flex flex-col items-start justify-center">
            <div className="flex items-center gap-2">
              <RedCrossIcon className="w-10 h-10 flex-shrink-0 text-[#d72b2b]" />
              <div className="flex flex-col text-left leading-[1.05]">
                <span className="text-[#10223d] font-black text-[13px] tracking-wide">CRUZ ROJA</span>
                <span className="text-[#10223d] font-black text-[13px] tracking-wide">MEXICANA</span>
              </div>
            </div>
            <div className="flex flex-col text-left leading-[1.1] mt-2.5">
              <span className="text-[#10223d] font-extrabold text-[13.5px] tracking-wider uppercase">DELEGACIÓN</span>
              <span className="text-[#10223d] font-extrabold text-[13.5px] tracking-wider uppercase">CANCÚN</span>
            </div>
          </div>
        </div>

        {/* Nombre completo (Información Personal) */}
        <div className="mt-5 text-center px-1">
          <h3
            className="text-[#10223d] font-black text-[20px] tracking-wide uppercase leading-tight truncate"
            title={displayName}
          >
            {displayName}
          </h3>
        </div>

        {/* Banner de Área de Trabajo (Información Personal) */}
        <div className="mt-3.5 rounded-lg border border-slate-200 bg-white shadow-2xs flex items-center h-[36px] px-3.5 overflow-hidden">
          <div
            className="w-[6px] h-[22px] rounded-full mr-3 flex-shrink-0"
            style={{ backgroundColor: data.areaColor || "#319dd1" }}
          />
          <span className="text-[#10223d] font-black text-[12.5px] tracking-wide uppercase truncate">
            ÁREA: {displayArea}
          </span>
        </div>

        {/* Datos con Íconos (Únicamente campos de los formularios y el ID de registro) */}
        <div className="mt-4 mb-4 px-3 space-y-3.5 text-left">
          {/* ID de Registro */}
          <div className="flex items-center gap-3">
            <div className="w-[18px] h-[18px] flex-shrink-0 flex items-center justify-center text-[#10223d]">
              <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                <rect width="20" height="15" x="2" y="5" rx="2.5" />
                <circle cx="8" cy="11.5" r="2" />
                <path d="M5.5 16a2.5 2.5 0 0 1 5 0" />
                <line x1="14" x2="18.5" y1="10" y2="10" />
                <line x1="14" x2="18.5" y1="14" y2="14" />
              </svg>
            </div>
            <span className="text-[#10223d] font-extrabold text-[12px] tracking-wide">
              ID: {displayId}
            </span>
          </div>

          {/* Tipo de Sangre (Formulario de Emergencias) */}
          <div className="flex items-center gap-3">
            <div className="w-[18px] h-[18px] flex-shrink-0 flex items-center justify-center text-[#d72b2b]">
              <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
              </svg>
            </div>
            <span className="text-[#10223d] font-extrabold text-[12px] tracking-wide">
              TIPO DE SANGRE: {displaySangre}
            </span>
          </div>
        </div>
      </div>

      {/* Barra Inferior Azul Marino */}
      <div className="bg-[#10223d] h-[50px] px-5 flex items-center justify-between rounded-b-[21px] mt-auto">
        <span className="text-white font-extrabold text-[11px] tracking-widest uppercase">
          SISTEMA NACIONAL DE REGISTRO
        </span>
        <div className="w-[32px] h-[32px] bg-white rounded p-0.5 flex items-center justify-center flex-shrink-0 shadow-xs">
          {data.qrCodeUrl ? (
            <img src={data.qrCodeUrl} alt="QR Registro" className="w-full h-full object-contain" />
          ) : (
            <MiniQrCode className="w-full h-full" />
          )}
        </div>
      </div>
    </div>
  )
}
