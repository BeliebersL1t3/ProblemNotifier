import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import {
    FileSpreadsheet,
    X,
    CheckCircle2,
    AlertTriangle,
    Info,
    Copy,
    CheckCheck,
    PlusCircle,
    Calendar,
    ChevronDown,
    Search,
    Check,
    Loader2,
    Layers,
    DownloadCloud,
    ExternalLink,
} from 'lucide-react';

export function YearlySpreadsheetManagerModal({
    open,
    onOpenChange,
    initialYear = '2027',
    yearlySpreadsheets = {},
    botEmail = '',
    isDark = false,
    lang = 'id',
    onConnected,
    onOpenPullEdits,
}) {
    const isEn = lang === 'en';
    const [newSheetYear, setNewSheetYear] = useState(String(initialYear || '2027'));
    const [newSheetUrl, setNewSheetUrl] = useState('');
    const [isConnectingSheet, setIsConnectingSheet] = useState(false);
    const [sheetConnectMessage, setSheetConnectMessage] = useState(null);
    const [copiedBotEmail, setCopiedBotEmail] = useState(false);
    const [isYearDropdownOpen, setIsYearDropdownOpen] = useState(false);
    const [yearSearchQuery, setYearSearchQuery] = useState('');
    const yearComboboxRef = useRef(null);

    useEffect(() => {
        if (open) {
            setSheetConnectMessage(null);
            if (initialYear) {
                setNewSheetYear(String(initialYear));
            }
        }
    }, [open, initialYear]);

    useEffect(() => {
        function handleClickOutside(event) {
            if (yearComboboxRef.current && !yearComboboxRef.current.contains(event.target)) {
                setIsYearDropdownOpen(false);
            }
        }
        if (isYearDropdownOpen) {
            document.addEventListener('mousedown', handleClickOutside);
            return () => document.removeEventListener('mousedown', handleClickOutside);
        }
    }, [isYearDropdownOpen]);

    const selectableConnectionYears = useMemo(() => {
        const currentYr = new Date().getFullYear();
        const startYr = 2023;
        const endYr = Math.max(currentYr + 6, 2035);
        const list = [];
        for (let y = startYr; y <= endYr; y++) {
            const strYr = String(y);
            const isConn = Boolean(yearlySpreadsheets?.[strYr] || (y === 2026 && yearlySpreadsheets?.['2026']));
            const isDef = strYr === '2026';
            list.push({
                year: strYr,
                isConnected: isConn,
                isDefault: isDef,
                label: isDef
                    ? `${strYr} (${isEn ? 'Connected • 2026 Default' : 'Terhubung • Default 2026'})`
                    : isConn
                    ? `${strYr} (${isEn ? 'Connected' : 'Terhubung'})`
                    : `${strYr} (${isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan'})`,
            });
        }
        return list;
    }, [yearlySpreadsheets, isEn]);

    const filteredConnectionYears = useMemo(() => {
        const query = yearSearchQuery.trim();
        let list = [...selectableConnectionYears];

        if (query) {
            const isFourDigits = /^\d{4}$/.test(query);
            const queryNum = parseInt(query, 10);
            const existsInList = list.some((item) => item.year === query);

            if (isFourDigits && !existsInList && queryNum >= 2000 && queryNum <= 2100) {
                const isConn = Boolean(yearlySpreadsheets?.[query] || (query === '2026' && yearlySpreadsheets?.['2026']));
                list.unshift({
                    year: query,
                    isConnected: isConn,
                    isDefault: query === '2026',
                    label: isConn
                        ? `${query} (${isEn ? 'Connected' : 'Terhubung'})`
                        : `${query} (${isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan'})`,
                    isCustom: true,
                });
            }

            return list.filter(
                (item) =>
                    item.year.includes(query) ||
                    item.label.toLowerCase().includes(query.toLowerCase())
            );
        }

        if (newSheetYear && !list.some((item) => item.year === String(newSheetYear))) {
            const strYr = String(newSheetYear);
            const isConn = Boolean(yearlySpreadsheets?.[strYr] || (strYr === '2026' && yearlySpreadsheets?.['2026']));
            list.unshift({
                year: strYr,
                isConnected: isConn,
                isDefault: strYr === '2026',
                label: isConn
                    ? `${strYr} (${isEn ? 'Connected' : 'Terhubung'})`
                    : `${strYr} (${isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan'})`,
                isCustom: true,
            });
        }

        return list;
    }, [selectableConnectionYears, yearSearchQuery, yearlySpreadsheets, newSheetYear, isEn]);

    const selectedYearInfo = useMemo(() => {
        const strYr = String(newSheetYear);
        const found = selectableConnectionYears.find((item) => item.year === strYr);
        if (found) return found;
        const isConn = Boolean(yearlySpreadsheets?.[strYr] || (strYr === '2026' && yearlySpreadsheets?.['2026']));
        return {
            year: strYr,
            isConnected: isConn,
            isDefault: strYr === '2026',
            label: isConn
                ? `${strYr} (${isEn ? 'Connected' : 'Terhubung'})`
                : `${strYr} (${isEn ? '+ Ready to Connect' : '+ Siap Dihubungkan'})`,
        };
    }, [newSheetYear, selectableConnectionYears, yearlySpreadsheets, isEn]);

    const handleCopyBotEmail = () => {
        if (!botEmail) return;
        navigator.clipboard?.writeText(botEmail);
        setCopiedBotEmail(true);
        setTimeout(() => setCopiedBotEmail(false), 2500);
    };

    const handleConnectSheet = async (e) => {
        e?.preventDefault();
        const trimmedUrl = newSheetUrl.trim();
        if (!trimmedUrl) {
            setSheetConnectMessage({
                type: 'error',
                text: isEn
                    ? 'Please enter a valid Google Spreadsheet URL or ID.'
                    : 'Harap masukkan URL atau ID Google Spreadsheet yang valid.',
            });
            return;
        }

        setIsConnectingSheet(true);
        setSheetConnectMessage(null);
        try {
            const res = await axios.post('/lapangan/spreadsheets/connect', {
                year: parseInt(newSheetYear, 10),
                url: trimmedUrl,
            });

            if (res.data?.success) {
                setSheetConnectMessage({
                    type: 'success',
                    text:
                        res.data.message ||
                        (isEn
                            ? 'Spreadsheet connected and formatted successfully!'
                            : 'Spreadsheet berhasil dihubungkan dan diformat!'),
                });
                setNewSheetUrl('');
                const updatedSheets = res.data.yearly_spreadsheets || res.data.data;
                if (updatedSheets) {
                    onConnected?.(updatedSheets);
                } else {
                    onConnected?.(null);
                }
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(
                        new CustomEvent('telunas:sheet-drift-updated', {
                            detail: { force: true },
                        })
                    );
                }
            } else {
                setSheetConnectMessage({
                    type: 'error',
                    text:
                        res.data?.message ||
                        (isEn ? 'Failed to connect spreadsheet.' : 'Gagal menghubungkan spreadsheet.'),
                });
            }
        } catch (err) {
            console.error('[YearlySpreadsheetManagerModal] Error connecting spreadsheet:', err);
            const errMsg =
                err.response?.data?.message ||
                err.message ||
                (isEn
                    ? 'Error connecting spreadsheet. Please ensure the bot has Editor access.'
                    : 'Gagal menghubungkan spreadsheet. Pastikan bot memiliki akses Editor.');
            setSheetConnectMessage({
                type: 'error',
                text: errMsg,
            });
        } finally {
            setIsConnectingSheet(false);
        }
    };

    if (!open || typeof document === 'undefined') {
        return null;
    }

    return createPortal(
        <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => onOpenChange?.(false)}
        >
            <div
                className={`border rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-2xl overflow-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700/80 text-white' : 'bg-white border-slate-200 text-slate-900'
                }`}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div
                    className={`flex items-center justify-between px-5 py-4 border-b shrink-0 ${
                        isDark ? 'border-slate-700/70' : 'border-slate-200'
                    }`}
                >
                    <div className="flex items-center gap-2.5">
                        <div
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                isDark ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-100 text-emerald-700'
                            }`}
                        >
                            <FileSpreadsheet className="w-4 h-4" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold">
                                {isEn ? 'Yearly Google Spreadsheet Manager' : 'Kelola Google Spreadsheet Tahunan'}
                            </h3>
                            <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isEn
                                    ? 'Link separate Google Spreadsheets for each operating year (2025, 2026, etc.)'
                                    : 'Tautkan file Google Spreadsheet terpisah untuk tiap tahun operasional'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => onOpenChange?.(false)}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Modal Body (Scrollable) */}
                <div className="px-5 py-4 overflow-y-auto min-h-0 space-y-4 flex-1 text-xs">
                    {sheetConnectMessage && (
                        <div
                            className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                                sheetConnectMessage.type === 'success'
                                    ? isDark
                                        ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
                                        : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                    : isDark
                                    ? 'bg-rose-950/50 border-rose-700/60 text-rose-300'
                                    : 'bg-rose-50 border-rose-300 text-rose-800'
                            }`}
                        >
                            {sheetConnectMessage.type === 'success' ? (
                                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                            ) : (
                                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                            )}
                            <div className="flex-1 font-medium">{sheetConnectMessage.text}</div>
                        </div>
                    )}

                    {/* Section 1: Service Account sharing guide */}
                    <div
                        className={`p-3.5 rounded-xl border space-y-2.5 ${
                            isDark ? 'bg-slate-800/60 border-slate-700/70' : 'bg-slate-50 border-slate-200'
                        }`}
                    >
                        <div className={`flex items-center gap-1.5 font-bold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                            <Info className="w-3.5 h-3.5" />
                            <span>{isEn ? 'How to Add a Yearly Spreadsheet:' : 'Panduan Menghubungkan Spreadsheet Baru:'}</span>
                        </div>
                        <ol className="list-decimal list-inside space-y-1.5 text-[11px] leading-relaxed opacity-90">
                            <li>
                                {isEn ? 'Create a new Google Sheet in your personal Google Drive (e.g. named ' : 'Buat file Google Sheet baru di Google Drive Anda (contoh: '}
                                <span className={`font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                                    Telunas Issue Tracker - 2025
                                </span>
                                ).
                            </li>
                            <li>
                                {isEn ? "Click 'Share' on your Google Sheet and invite this Service Account bot as " : "Klik tombol 'Share' (Bagikan) dan tambahkan bot Service Account ini sebagai "}
                                <span className={`font-bold underline ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>Editor</span>:
                            </li>
                        </ol>

                        <div className="flex items-center gap-2 pt-1">
                            <div
                                className={`flex-1 font-mono text-[11px] px-3 py-2 rounded-lg border truncate ${botEmail ? 'select-all' : 'italic opacity-75'} ${
                                    isDark ? 'bg-slate-950 border-slate-700 text-emerald-400' : 'bg-white border-slate-300 text-emerald-700'
                                }`}
                            >
                                {botEmail || (isEn ? 'Service Account email from google-credentials.json' : 'Email Service Account di google-credentials.json')}
                            </div>
                            <button
                                type="button"
                                onClick={handleCopyBotEmail}
                                disabled={!botEmail}
                                className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs transition-colors duration-150 ${
                                    !botEmail ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                                } ${
                                    copiedBotEmail
                                        ? 'bg-emerald-600 text-white'
                                        : isDark
                                        ? 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                                        : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                                }`}
                            >
                                {copiedBotEmail ? (
                                    <>
                                        <CheckCheck className="w-3.5 h-3.5" />
                                        <span>{isEn ? 'Copied!' : 'Tersalin!'}</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>{isEn ? 'Copy Email' : 'Salin Email'}</span>
                                    </>
                                )}
                            </button>
                        </div>
                        <p className={`text-[10px] italic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isEn
                                ? 'Once shared, our bot will automatically create 12 monthly tabs (Januari - Desember), apply standard teal headers, and sync the tickets.'
                                : 'Setelah dibagikan, bot otomatis membuat 12 tab bulanan (Januari - Desember), menerapkan header teal standar, dan menyinkronkan tiket.'}
                        </p>
                    </div>

                    {/* Section 2: Connect form */}
                    <form
                        onSubmit={handleConnectSheet}
                        className={`p-3.5 rounded-xl border space-y-3 ${
                            isDark ? 'bg-slate-800/40 border-slate-700/70' : 'bg-slate-50/70 border-slate-200'
                        }`}
                    >
                        <h4 className="font-bold flex items-center gap-1.5">
                            <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{isEn ? 'Connect New Year Spreadsheet' : 'Hubungkan Spreadsheet Tahun Baru'}</span>
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                            <div className="sm:col-span-2">
                                <label className={`block text-[10px] font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                    {isEn ? 'Year (Search or Type)' : 'Tahun (Cari atau Ketik)'}
                                </label>
                                <div className="relative" ref={yearComboboxRef}>
                                    <button
                                        type="button"
                                        disabled={isConnectingSheet}
                                        onClick={() => {
                                            setIsYearDropdownOpen(!isYearDropdownOpen);
                                            setYearSearchQuery('');
                                        }}
                                        className={`w-full px-3 py-2 rounded-lg text-xs font-semibold border flex items-center justify-between gap-1.5 transition-colors duration-150 text-left cursor-pointer ${
                                            isDark
                                                ? 'bg-slate-900 border-slate-700 text-white hover:border-slate-500'
                                                : 'bg-white border-slate-300 text-slate-800 hover:border-slate-400'
                                        }`}
                                    >
                                        <span className="truncate flex items-center gap-1.5 min-w-0">
                                            <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                            <span className="font-bold text-xs">{selectedYearInfo.year}</span>
                                            <span
                                                className={`text-[10px] px-1.5 py-0.5 rounded font-normal truncate ${
                                                    selectedYearInfo.isDefault
                                                        ? 'bg-emerald-500/20 text-emerald-300'
                                                        : selectedYearInfo.isConnected
                                                        ? 'bg-teal-500/20 text-teal-300'
                                                        : 'bg-blue-500/20 text-blue-300'
                                                }`}
                                            >
                                                {selectedYearInfo.isDefault
                                                    ? 'Default'
                                                    : selectedYearInfo.isConnected
                                                    ? isEn
                                                        ? 'Connected'
                                                        : 'Terhubung'
                                                    : isEn
                                                    ? '+ Ready'
                                                    : '+ Siap Dihubungkan'}
                                            </span>
                                        </span>
                                        <ChevronDown
                                            className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform ${
                                                isYearDropdownOpen ? 'rotate-180' : ''
                                            }`}
                                        />
                                    </button>

                                    {isYearDropdownOpen && (
                                        <div
                                            className={`absolute left-0 mt-1 w-full min-w-[260px] rounded-xl border shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 backdrop-blur-xl ${
                                                isDark
                                                    ? 'bg-slate-900/95 border-slate-700 text-white'
                                                    : 'bg-white/95 border-slate-200 text-slate-900'
                                            }`}
                                        >
                                            <div className="relative mb-2">
                                                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                                <input
                                                    type="text"
                                                    autoFocus
                                                    value={yearSearchQuery}
                                                    onChange={(e) => setYearSearchQuery(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            if (filteredConnectionYears.length > 0) {
                                                                setNewSheetYear(filteredConnectionYears[0].year);
                                                                setIsYearDropdownOpen(false);
                                                                setYearSearchQuery('');
                                                            }
                                                        }
                                                    }}
                                                    placeholder={isEn ? 'Search or type year (e.g. 2090)...' : 'Cari / ketik tahun (cth: 2090)...'}
                                                    className={`w-full pl-8 pr-7 py-1.5 rounded-lg text-xs border outline-none font-medium ${
                                                        isDark
                                                            ? 'bg-slate-950/80 border-slate-700 text-white placeholder-slate-500 focus:border-emerald-500'
                                                            : 'bg-slate-100 border-slate-300 text-slate-800 placeholder-slate-400 focus:border-emerald-500'
                                                    }`}
                                                />
                                                {yearSearchQuery && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setYearSearchQuery('')}
                                                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-white cursor-pointer"
                                                    >
                                                        <X className="w-3 h-3" />
                                                    </button>
                                                )}
                                            </div>

                                            <div className="max-h-48 overflow-y-auto space-y-0.5 pr-1 text-xs">
                                                {filteredConnectionYears.length === 0 ? (
                                                    <div className="py-3 px-2 text-center text-[11px] text-slate-400">
                                                        {isEn
                                                            ? 'No year matching. Type a 4-digit year like 2090.'
                                                            : 'Tahun tidak ditemukan. Ketik 4 digit tahun misal 2090.'}
                                                    </div>
                                                ) : (
                                                    filteredConnectionYears.map((item) => {
                                                        const isSelected = String(newSheetYear) === item.year;
                                                        return (
                                                            <button
                                                                key={item.year}
                                                                type="button"
                                                                onClick={() => {
                                                                    setNewSheetYear(item.year);
                                                                    setIsYearDropdownOpen(false);
                                                                    setYearSearchQuery('');
                                                                }}
                                                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                                                                    isSelected
                                                                        ? isDark
                                                                            ? 'bg-emerald-600/20 text-emerald-300 font-bold border border-emerald-500/30'
                                                                            : 'bg-emerald-50 text-emerald-800 font-bold border border-emerald-300'
                                                                        : isDark
                                                                        ? 'hover:bg-slate-800 text-slate-200'
                                                                        : 'hover:bg-slate-100 text-slate-800'
                                                                }`}
                                                            >
                                                                <div className="flex items-center gap-2 truncate">
                                                                    <span className="font-mono font-bold text-xs">{item.year}</span>
                                                                    <span
                                                                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${
                                                                            item.isDefault
                                                                                ? isDark
                                                                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                                                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                                                                : item.isConnected
                                                                                ? isDark
                                                                                    ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                                                                                    : 'bg-teal-100 text-teal-800 border border-teal-300'
                                                                                : isDark
                                                                                ? 'bg-blue-500/10 text-blue-300 border border-blue-500/20'
                                                                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                                                                        }`}
                                                                    >
                                                                        {item.isDefault
                                                                            ? 'Default 2026'
                                                                            : item.isConnected
                                                                            ? isEn
                                                                                ? 'Connected'
                                                                                : 'Terhubung'
                                                                            : isEn
                                                                            ? '+ Ready to Connect'
                                                                            : '+ Siap Dihubungkan'}
                                                                    </span>
                                                                </div>
                                                                {isSelected && (
                                                                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 ml-1.5" />
                                                                )}
                                                            </button>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="sm:col-span-3">
                                <label className={`block text-[10px] font-semibold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                    {isEn ? 'Google Spreadsheet URL or Sheet ID' : 'URL atau ID Google Spreadsheet'}
                                </label>
                                <input
                                    type="text"
                                    value={newSheetUrl}
                                    onChange={(e) => setNewSheetUrl(e.target.value)}
                                    placeholder="https://docs.google.com/spreadsheets/d/1.../edit"
                                    className={`w-full px-3 py-2 rounded-lg text-xs border font-mono ${
                                        isDark ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-500' : 'bg-white border-slate-300 text-slate-800 placeholder-slate-400'
                                    }`}
                                />
                            </div>
                        </div>
                        <div className="flex justify-end pt-1">
                            <button
                                type="submit"
                                disabled={isConnectingSheet}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white keep-white shadow-sm transition-colors duration-150 cursor-pointer"
                            >
                                {isConnectingSheet ? (
                                    <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>{isEn ? 'Configuring 12 tabs & syncing...' : 'Menyiapkan 12 tab & sinkronisasi...'}</span>
                                    </>
                                ) : (
                                    <>
                                        <FileSpreadsheet className="w-3.5 h-3.5" />
                                        <span>{isEn ? 'Connect & Auto-Format 12 Tabs' : 'Hubungkan & Format 12 Tab'}</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>

                    {/* Section 3: Connected yearly spreadsheets */}
                    <div className="space-y-2 pt-1">
                        <h4 className="font-bold flex items-center justify-between text-xs">
                            <span className="flex items-center gap-1.5">
                                <Layers className="w-3.5 h-3.5 text-sky-400" />
                                <span>{isEn ? 'Connected Yearly Spreadsheets' : 'Spreadsheet Tahunan Terhubung'}</span>
                            </span>
                            <span className="text-[10px] opacity-75">
                                {Object.keys(yearlySpreadsheets).length} {isEn ? 'connected' : 'terhubung'}
                            </span>
                        </h4>

                        <div className="space-y-2">
                            {Object.entries(yearlySpreadsheets).map(([year, info]) => (
                                <div
                                    key={year}
                                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                        isDark ? 'bg-slate-800/80 border-slate-700/80' : 'bg-slate-50 border-slate-200'
                                    }`}
                                >
                                    <div className="space-y-1 min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-bold text-sm text-emerald-500">
                                                {year}
                                            </span>
                                            {info.title && (
                                                <span className={`text-xs font-semibold truncate max-w-xs ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                                    • {info.title}
                                                </span>
                                            )}
                                            {info.is_default ? (
                                                <span
                                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                                        isDark
                                                            ? 'bg-emerald-950/80 border-emerald-700 text-emerald-300'
                                                            : 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                                    }`}
                                                >
                                                    {isEn ? 'Default / Live' : 'Utama / Aktif'}
                                                </span>
                                            ) : (
                                                <span
                                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                                        isDark
                                                            ? 'bg-sky-950/80 border-sky-700 text-sky-300'
                                                            : 'bg-sky-100 border-sky-300 text-sky-800'
                                                    }`}
                                                >
                                                    {isEn ? 'Connected' : 'Terkoneksi'}
                                                </span>
                                            )}
                                            <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                                12 {isEn ? 'monthly tabs ready' : 'tab bulanan siap'}
                                                {info.synced_issues_count !== undefined && (
                                                    <span className={`ml-1 font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                                                        ({info.synced_issues_count} {isEn ? 'issues synced' : 'tiket disinkronkan'})
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                        <div className={`text-[10px] font-mono truncate max-w-md ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                            ID: {info.spreadsheet_id}
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 self-end sm:self-center">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onOpenChange?.(false);
                                                onOpenPullEdits?.(Number(year));
                                            }}
                                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border font-semibold text-xs transition-colors duration-150 cursor-pointer ${
                                                isDark
                                                    ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-300'
                                                    : 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-700'
                                            }`}
                                            title={isEn ? `Preview safe text edits from ${year} Sheet` : `Tinjau perubahan teks aman dari Sheet ${year}`}
                                        >
                                            <DownloadCloud className="w-3 h-3" />
                                            <span>{isEn ? 'Pull Edits' : 'Tarik Edit'}</span>
                                        </button>
                                        <a
                                            href={info.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white font-semibold text-xs transition-colors duration-150"
                                        >
                                            <span>{isEn ? 'Open Sheet' : 'Buka Sheet'}</span>
                                            <ExternalLink className="w-3 h-3" />
                                        </a>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div
                    className={`px-5 py-3.5 border-t flex justify-end shrink-0 ${
                        isDark ? 'border-slate-700/70' : 'border-slate-200'
                    }`}
                >
                    <button
                        type="button"
                        onClick={() => onOpenChange?.(false)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                            isDark ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                        }`}
                    >
                        {isEn ? 'Close' : 'Tutup'}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}

export default YearlySpreadsheetManagerModal;
