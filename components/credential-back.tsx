"use client"

import React from "react"
import type { CredentialData } from "@/components/credential-designer"
import {
  TopAccentBar,
  RedCrossIcon,
  LargeQrCode,
  formatFolio,
} from "@/components/credential-helpers"

interface CredentialBackProps {
  data: CredentialData & { qrCodeUrl?: string }
}

export function CredentialBack({ data }: CredentialBackProps) {
  const displayMiembro = data.miembroDesde?.trim() ? data.miembroDesde : "N/A"
  const displayEmergencias = data.emergencyContact?.trim() ? data.emergencyContact : "N/A"
  const displayParentesco = data.parentesco?.trim() ? data.parentesco : "N/A"
  const displayTelefono = data.telefono?.trim() ? data.telefono : "N/A"
  const displaySangre = data.tipoSangre?.trim() ? data.tipoSangre : "N/A"
  const displayAlergias = data.alergias?.trim() ? data.alergias : "N/A"
  const displayCurp = data.curp?.trim() ? data.curp : "N/A"

  return (
    <div className="w-[340px] h-[540px] bg-white relative overflow-hidden rounded-[22px] border border-slate-200/90 shadow-sm font-sans select-none flex flex-col justify-between">
      {/* Barra superior institucional diagonal (rojo + turquesa + rojo) */}
      <TopAccentBar />

      {/* Badge de Vigencia superior derecho */}
      <div className="absolute top-[14px] right-[16px] z-10 bg-[#10223d] text-white text-[9.5px] font-extrabold px-3 py-[2px] rounded-full uppercase tracking-wider shadow-xs">
        VIGENCIA {data.vigencia || "2026"}
      </div>

      {/* Contenido Principal con distribución vertical equilibrada */}
      <div className="pt-9 px-4 flex-1 flex flex-col justify-between">
        {/* Cabecera institucional */}
        <div className="text-center pt-0 pb-1">
          <h1 className="text-[#10223d] font-black text-[15.5px] tracking-wide leading-tight uppercase">
            DATOS ADICIONALES
          </h1>
          <h2 className="text-[#10223d] font-black text-[15.5px] tracking-wide leading-tight uppercase">
            Y VERIFICACIÓN
          </h2>

          {/* Logo Cruz Roja Mexicana centrado */}
          <div className="flex items-center justify-center gap-2 mt-1.5">
            <RedCrossIcon className="w-7 h-7 flex-shrink-0 text-[#d72b2b]" />
            <div className="flex flex-col text-left leading-[1.05]">
              <span className="text-[#10223d] font-black text-[11.5px] tracking-wide">CRUZ ROJA</span>
              <span className="text-[#10223d] font-black text-[11.5px] tracking-wide">MEXICANA</span>
            </div>
          </div>
        </div>

        {/* Sección Central de 2 Columnas: Todos los campos del formulario de Emergencias */}
        <div className="mt-2.5 mb-1 px-1 flex items-stretch justify-between gap-2.5 flex-1">
          {/* Columna Izquierda: Información de Emergencias (6 campos) */}
          <div className="w-[51%] flex flex-col justify-between py-0.5 space-y-2">
            {/* 1. MIEMBRO DESDE */}
            <div className="flex items-center gap-2">
              <div className="w-5 flex-shrink-0 flex items-center justify-center text-[#10223d]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                  <rect width="18" height="20" x="3" y="2" rx="3" />
                  <line x1="8" x2="16" y1="6" y2="6" strokeLinecap="round" />
                  <line x1="12" x2="12" y1="11" y2="17" strokeLinecap="round" />
                  <line x1="9" x2="15" y1="14" y2="14" strokeLinecap="round" />
                </svg>
              </div>
              <div className="w-[2px] h-[28px] bg-[#10223d] rounded-full flex-shrink-0" />
              <div className="flex flex-col leading-tight text-left min-w-0">
                <span className="text-[#10223d] font-extrabold text-[8px] uppercase leading-none">MIEMBRO DESDE:</span>
                <span className="text-[#10223d] font-black text-[10.5px] leading-tight mt-0.5 truncate">
                  {displayMiembro}
                </span>
              </div>
            </div>

            {/* 2. CONTACTO DE EMERGENCIA */}
            <div className="flex items-center gap-2">
              <div className="w-5 flex-shrink-0 flex items-center justify-center text-[#10223d]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
              </div>
              <div className="w-[2px] h-[28px] bg-[#10223d] rounded-full flex-shrink-0" />
              <div className="flex flex-col leading-tight text-left min-w-0">
                <span className="text-[#10223d] font-extrabold text-[8px] uppercase leading-none">EMERGENCIAS:</span>
                <span
                  className="text-[#10223d] font-black text-[10px] leading-tight mt-0.5 truncate uppercase"
                  title={displayEmergencias}
                >
                  {displayEmergencias}
                </span>
              </div>
            </div>

            {/* 3. PARENTESCO */}
            <div className="flex items-center gap-2">
              <div className="w-5 flex-shrink-0 flex items-center justify-center text-[#10223d]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </div>
              <div className="w-[2px] h-[28px] bg-[#10223d] rounded-full flex-shrink-0" />
              <div className="flex flex-col leading-tight text-left min-w-0">
                <span className="text-[#10223d] font-extrabold text-[8px] uppercase leading-none">PARENTESCO:</span>
                <span className="text-[#10223d] font-black text-[10px] leading-tight mt-0.5 truncate uppercase">
                  {displayParentesco}
                </span>
              </div>
            </div>

            {/* 4. TELÉFONO */}
            <div className="flex items-center gap-2">
              <div className="w-5 flex-shrink-0 flex items-center justify-center text-[#10223d]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
              </div>
              <div className="w-[2px] h-[28px] bg-[#10223d] rounded-full flex-shrink-0" />
              <div className="flex flex-col leading-tight text-left min-w-0">
                <span className="text-[#10223d] font-extrabold text-[8px] uppercase leading-none">TELÉFONO:</span>
                <span className="text-[#10223d] font-black text-[10px] leading-tight mt-0.5 truncate uppercase">
                  {displayTelefono}
                </span>
              </div>
            </div>

            {/* 5. TIPO DE SANGRE */}
            <div className="flex items-center gap-2">
              <div className="w-5 flex-shrink-0 flex items-center justify-center text-[#10223d]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                  <rect width="20" height="15" x="2" y="7" rx="3" />
                  <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" strokeLinecap="round" />
                  <line x1="12" x2="12" y1="11" y2="17" strokeLinecap="round" />
                  <line x1="9" x2="15" y1="14" y2="14" strokeLinecap="round" />
                </svg>
              </div>
              <div className="w-[2px] h-[28px] bg-[#10223d] rounded-full flex-shrink-0" />
              <div className="flex flex-col leading-tight text-left min-w-0">
                <span className="text-[#10223d] font-extrabold text-[8px] uppercase leading-none">TIPO DE SANGRE:</span>
                <span className="text-[#10223d] font-black text-[10.5px] leading-tight mt-0.5 truncate">
                  {displaySangre}
                </span>
              </div>
            </div>

            {/* 6. ALERGIAS */}
            <div className="flex items-center gap-2">
              <div className="w-5 flex-shrink-0 flex items-center justify-center text-[#10223d]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                  <line x1="10" x2="20" y1="6" y2="6" strokeLinecap="round" />
                  <line x1="10" x2="20" y1="12" y2="12" strokeLinecap="round" />
                  <line x1="10" x2="20" y1="18" y2="18" strokeLinecap="round" />
                  <circle cx="5" cy="6" r="1.5" fill="currentColor" />
                  <circle cx="5" cy="12" r="1.5" fill="currentColor" />
                  <circle cx="5" cy="18" r="1.5" fill="currentColor" />
                </svg>
              </div>
              <div className="w-[2px] h-[28px] bg-[#10223d] rounded-full flex-shrink-0" />
              <div className="flex flex-col leading-tight text-left min-w-0">
                <span className="text-[#10223d] font-extrabold text-[8px] uppercase leading-none">ALERGIAS:</span>
                <span className="text-[#10223d] font-black text-[10px] leading-tight mt-0.5 truncate uppercase">
                  {displayAlergias}
                </span>
              </div>
            </div>
          </div>

          {/* Columna Derecha: CURP + Código QR + Texto Validar */}
          <div className="w-[47%] flex flex-col items-center justify-between py-0.5">
            {/* 7. Caja de CURP/NSS (Formulario de Emergencias) */}
            <div className="w-full border-2 border-[#10223d] rounded-xl py-1 px-1.5 text-center bg-white shadow-2xs mb-1">
              <span className="text-[#10223d] font-black text-[9px] uppercase tracking-wider block leading-none">
                CURP/NSS
              </span>
              <span className="text-[#10223d] font-black text-[8.5px] font-mono tracking-tight block uppercase truncate mt-0.5">
                {displayCurp}
              </span>
            </div>

            {/* Código QR grande con marca de agua Cruz Roja al centro */}
            <div className="relative w-[120px] h-[120px] bg-white p-1 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-center my-0.5">
              {data.qrCodeUrl ? (
                <img
                  src={data.qrCodeUrl}
                  alt="Código QR de Validación"
                  className="w-full h-full object-contain"
                />
              ) : (
                <LargeQrCode className="w-full h-full" />
              )}

              {/* Logo centrado en el QR */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-7 h-7 bg-white/95 rounded-sm p-0.5 shadow-xs flex items-center justify-center border border-slate-200/60">
                  <RedCrossIcon className="w-4 h-4 text-[#d72b2b]" />
                </div>
              </div>
            </div>

            {/* Texto inferior de verificación online */}
            <div className="text-center leading-[1.1] mt-0.5">
              <p className="text-[#10223d] font-black text-[9.5px] tracking-wider uppercase">
                VALIDAR
              </p>
              <p className="text-[#10223d] font-black text-[9.5px] tracking-wider uppercase">
                AUTENTICIDAD
              </p>
              <p className="text-[#10223d] font-black text-[9.5px] tracking-wider uppercase">
                ONLINE
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Pie de Página Azul Marino Institucional */}
      <div className="bg-[#10223d] text-white pt-2 pb-2.5 px-3 flex flex-col items-center text-center rounded-b-[21px] mt-auto min-h-[114px]">
        <p className="text-slate-200 text-[10px] font-medium tracking-wide">
          Atentamente
        </p>

        {/* Firma auténtica en blanco y Sello oficial en rojo */}
        <div className="my-0.5 flex items-center justify-center h-[40px]">
          <img
            src="/images/credential-signature-seal.png"
            alt="Firma y Sello Oficial"
            className="h-full w-auto object-contain"
          />
        </div>

        <p className="text-white font-extrabold text-[8.5px] tracking-wider uppercase leading-tight">
          LIC. AMÍLCAR MANUEL GALAVIZ AGUILAR
        </p>
        <p className="text-slate-300 font-semibold text-[7.5px] tracking-wider uppercase leading-tight">
          DIRECTOR GENERAL
        </p>

        <p className="text-slate-300 font-medium text-[7px] tracking-wider uppercase mt-1 leading-none">
          FOLIO DE VERIFICACIÓN: CRM-BACK-{data.vigencia || "2026"}-{formatFolio(data.credentialId)}
        </p>
      </div>
    </div>
  )
}
