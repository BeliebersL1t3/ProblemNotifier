import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/UI/Dialog';
import { fetchBotStatusShared } from '@/services/botStatusCache';
import {
    Power,
    AlertTriangle,
    Loader2,
    QrCode,
    ExternalLink,
    RefreshCw,
    Send,
    CheckCircle2,
} from 'lucide-react';

const MAX_POLL_ATTEMPTS = 15;
const POLL_INTERVAL_MS = 2000;

export function BotOfflinePromptModal({
    open,
    onOpenChange,
    botStatus = null,
    isDark = false,
    lang = 'id',
    recipientLabel = '',
    onBotReadyAndContinue,
}) {
    const isEn = lang !== 'id';
    const [liveStatus, setLiveStatus] = useState(botStatus);
    const [phase, setPhase] = useState('idle'); // 'idle' | 'starting' | 'waiting' | 'sending' | 'needs_pairing' | 'error'
    const [elapsedSec, setElapsedSec] = useState(0);
    const [errorMsg, setErrorMsg] = useState('');

    const abortedRef = useRef(false);
    const pollTimerRef = useRef(null);
    const elapsedTimerRef = useRef(null);

    const clearTimers = useCallback(() => {
        if (pollTimerRef.current) {
            clearTimeout(pollTimerRef.current);
            pollTimerRef.current = null;
        }
        if (elapsedTimerRef.current) {
            clearInterval(elapsedTimerRef.current);
            elapsedTimerRef.current = null;
        }
    }, []);

    useEffect(() => {
        if (open) {
            abortedRef.current = false;
            setLiveStatus(botStatus);
            setElapsedSec(0);
            setErrorMsg('');
            const raw = String(botStatus?.status || 'offline').toLowerCase();
            const connected = Boolean(botStatus?.connected);
            const pairing = !connected && ['qr_ready', 'pairing_ready', 'unlinked', 'logged_out'].includes(raw);
            setPhase(pairing ? 'needs_pairing' : 'idle');
        } else {
            abortedRef.current = true;
            clearTimers();
        }

        return () => {
            abortedRef.current = true;
            clearTimers();
        };
    }, [open, botStatus, clearTimers]);

    const rawStatus = String(liveStatus?.status || 'offline').toLowerCase();
    const isConnected = Boolean(liveStatus?.connected);
    const needsPairing =
        !isConnected && ['qr_ready', 'pairing_ready', 'unlinked', 'logged_out'].includes(rawStatus);
    const isBooting =
        !isConnected && !needsPairing && rawStatus !== '' && rawStatus !== 'offline';

    const showNeedsPairingState = needsPairing || phase === 'needs_pairing';
    const isBusy = phase === 'starting' || phase === 'waiting' || phase === 'sending';

    const handleClose = () => {
        if (phase === 'sending') return;
        abortedRef.current = true;
        clearTimers();
        onOpenChange?.(false);
    };

    const openBotControlModal = (tab = 'status') => {
        abortedRef.current = true;
        clearTimers();
        onOpenChange?.(false);
        window.dispatchEvent(new CustomEvent('telunas:open-bot-control', { detail: { tab } }));
    };

    const handleStartAndContinue = async () => {
        abortedRef.current = false;
        clearTimers();
        setErrorMsg('');
        setElapsedSec(0);

        // Start bot if not already booting
        if (!isBooting) {
            setPhase('starting');
            try {
                await axios.post('/api/bot/start', { version: 'v2' });
            } catch (err) {
                console.error('[BotOfflinePromptModal] Failed to start bot:', err);
                if (abortedRef.current) return;
                setErrorMsg(
                    err?.response?.data?.message ||
                        (isEn
                            ? 'Failed to send start command to WhatsApp bot.'
                            : 'Gagal mengirim perintah menyalakan Bot WhatsApp.')
                );
                setPhase('error');
                return;
            }
        }

        if (abortedRef.current) return;

        setPhase('waiting');
        elapsedTimerRef.current = setInterval(() => {
            setElapsedSec((prev) => prev + 1);
        }, 1000);

        let attempts = 0;

        const pollOnce = async () => {
            if (abortedRef.current) return;
            attempts += 1;

            try {
                const polled = await fetchBotStatusShared({ force: true });
                if (abortedRef.current) return;
                setLiveStatus(polled);

                if (polled?.connected) {
                    clearTimers();
                    setPhase('sending');
                    try {
                        await onBotReadyAndContinue?.();
                    } catch (sendErr) {
                        console.error('[BotOfflinePromptModal] Continuation send failed:', sendErr);
                    }
                    if (!abortedRef.current) {
                        onOpenChange?.(false);
                    }
                    return;
                }

                const polledRaw = String(polled?.status || '').toLowerCase();
                if (['qr_ready', 'pairing_ready', 'unlinked', 'logged_out'].includes(polledRaw)) {
                    clearTimers();
                    setPhase('needs_pairing');
                    return;
                }
            } catch (pollErr) {
                console.error('[BotOfflinePromptModal] Error polling bot status:', pollErr);
            }

            if (abortedRef.current) return;

            if (attempts >= MAX_POLL_ATTEMPTS) {
                clearTimers();
                setErrorMsg(
                    isEn
                        ? 'Bot WA is still starting up in the background (over 30 seconds). You can open Bot Control to check logs or try again shortly.'
                        : 'Bot WA masih dalam proses menyala di latar belakang (lebih dari 30 detik). Silakan buka Kontrol Bot untuk cek log atau coba lagi sebentar lagi.'
                );
                setPhase('error');
                return;
            }

            pollTimerRef.current = setTimeout(pollOnce, POLL_INTERVAL_MS);
        };

        pollTimerRef.current = setTimeout(pollOnce, POLL_INTERVAL_MS);
    };

    const headerIconClass = showNeedsPairingState
        ? isDark
            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            : 'bg-amber-50 text-amber-600 border-amber-200'
        : phase === 'sending'
        ? isDark
            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
            : 'bg-emerald-50 text-emerald-600 border-emerald-200'
        : isBooting || phase === 'starting' || phase === 'waiting'
        ? isDark
            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
            : 'bg-sky-50 text-sky-600 border-sky-200'
        : isDark
        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
        : 'bg-rose-50 text-rose-600 border-rose-200';

    const titleText = showNeedsPairingState
        ? isEn
            ? 'WA Bot Needs Pairing / QR Scan'
            : 'Bot WA Perlu Pairing / Scan QR'
        : isBooting && phase === 'idle'
        ? isEn
            ? 'WA Bot Is Still Starting Up'
            : 'Bot WA Sedang Menyalakan Diri'
        : phase === 'sending'
        ? isEn
            ? 'Bot Connected — Sending Test Message'
            : 'Bot Terhubung — Mengirim Pesan Tes'
        : isEn
        ? 'WhatsApp Bot Is Offline'
        : 'Bot WhatsApp Sedang Mati';

    const descriptionText = showNeedsPairingState
        ? isEn
            ? 'Bot WA is running, but it is not linked to a WhatsApp account yet. Please scan the QR code or pair a number first.'
            : 'Bot WA sudah aktif, namun belum terhubung ke akun WhatsApp. Silakan scan QR atau lakukan pairing nomor terlebih dahulu.'
        : isBooting && phase === 'idle'
        ? isEn
            ? `Bot WA is currently booting up. Wait until it connects and automatically send the test message${recipientLabel ? ` to ${recipientLabel}` : ''}?`
            : `Bot WA sedang proses booting. Ingin menunggu hingga tersambung lalu otomatis mengirim pesan tes${recipientLabel ? ` ke ${recipientLabel}` : ''}?`
        : isEn
        ? `Cannot send a test WhatsApp message because Bot WA is currently offline. Turn on Bot WA now and automatically send it${recipientLabel ? ` to ${recipientLabel}` : ''} once connected?`
        : `Pesan tes belum bisa dikirim karena Bot WA sedang mati. Nyalakan Bot WA sekarang dan kirim otomatis${recipientLabel ? ` ke ${recipientLabel}` : ''} begitu tersambung?`;

    return (
        <Dialog
            open={open}
            onOpenChange={(nextOpen) => {
                if (!nextOpen) {
                    handleClose();
                } else {
                    onOpenChange?.(true);
                }
            }}
        >
            <DialogContent
                className={`max-w-md rounded-2xl border p-6 shadow-2xl liquid-glass-modal ${
                    isDark
                        ? 'liquid-glass-dark bg-slate-900 border-slate-700 text-slate-100'
                        : 'liquid-glass-light bg-white border-slate-200 text-slate-900'
                }`}
            >
                <DialogHeader className="space-y-3">
                    <div className="flex items-start gap-3">
                        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${headerIconClass}`}>
                            {showNeedsPairingState ? (
                                <QrCode className="w-5 h-5" />
                            ) : phase === 'sending' ? (
                                <CheckCircle2 className="w-5 h-5" />
                            ) : isBusy ? (
                                <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                                <Power className="w-5 h-5" />
                            )}
                        </div>
                        <div className="space-y-1 min-w-0">
                            <DialogTitle className={`text-base font-bold leading-snug ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {titleText}
                            </DialogTitle>
                            <DialogDescription className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                {descriptionText}
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                {/* Live Progress Box */}
                {isBusy && (
                    <div
                        className={`rounded-xl border px-3.5 py-3 flex items-center gap-3 text-xs font-medium ${
                            phase === 'sending'
                                ? isDark
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : isDark
                                ? 'bg-sky-500/10 border-sky-500/30 text-sky-200'
                                : 'bg-sky-50 border-sky-200 text-sky-800'
                        }`}
                    >
                        {phase === 'sending' ? (
                            <Send className="w-4 h-4 shrink-0 animate-pulse" />
                        ) : (
                            <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                        )}
                        <div className="min-w-0 flex-1">
                            {phase === 'starting' && (
                                <span>{isEn ? 'Starting Bot WA...' : 'Menyalakan Bot WA...'}</span>
                            )}
                            {phase === 'waiting' && (
                                <span>
                                    {isEn
                                        ? `Waiting for WhatsApp connection... (${elapsedSec}s)`
                                        : `Menunggu koneksi WhatsApp... (${elapsedSec}d)`}
                                </span>
                            )}
                            {phase === 'sending' && (
                                <span>
                                    {isEn
                                        ? 'Bot connected! Sending test message to WhatsApp...'
                                        : 'Bot terhubung! Mengirim pesan tes ke WhatsApp...'}
                                </span>
                            )}
                        </div>
                    </div>
                )}

                {/* Error Box */}
                {phase === 'error' && errorMsg && (
                    <div
                        className={`rounded-xl border px-3.5 py-3 flex items-start gap-2.5 text-xs ${
                            isDark
                                ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                                : 'bg-rose-50 border-rose-200 text-rose-800'
                        }`}
                    >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                        <p className="leading-relaxed">{errorMsg}</p>
                    </div>
                )}

                <DialogFooter className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-2">
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={phase === 'sending'}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                            isDark
                                ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                        }`}
                    >
                        {isEn ? 'Cancel' : 'Batal'}
                    </button>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        {!showNeedsPairingState && (
                            <button
                                type="button"
                                onClick={() => openBotControlModal('status')}
                                disabled={phase === 'sending'}
                                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                                    isDark
                                        ? 'bg-slate-800/80 hover:bg-slate-700 border-slate-600 text-slate-200'
                                        : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
                                }`}
                            >
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                <span>{isEn ? 'Open Bot Control' : 'Buka Kontrol Bot'}</span>
                            </button>
                        )}

                        {showNeedsPairingState ? (
                            <button
                                type="button"
                                onClick={() => openBotControlModal('pair')}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-white keep-white shadow-sm transition-colors cursor-pointer"
                            >
                                <QrCode className="w-3.5 h-3.5 shrink-0" />
                                <span>{isEn ? 'Open Bot Control (Scan QR)' : 'Buka Kontrol Bot (Scan QR)'}</span>
                            </button>
                        ) : phase === 'error' ? (
                            <button
                                type="button"
                                onClick={handleStartAndContinue}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white shadow-sm transition-colors cursor-pointer"
                            >
                                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                                <span>{isEn ? 'Try Again' : 'Coba Lagi'}</span>
                            </button>
                        ) : !isBusy ? (
                            <button
                                type="button"
                                onClick={handleStartAndContinue}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white shadow-sm transition-colors cursor-pointer"
                            >
                                {isBooting ? (
                                    <Loader2 className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                    <Power className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>
                                    {isBooting
                                        ? isEn
                                            ? 'Wait & Send Automatically'
                                            : 'Tunggu & Kirim Otomatis'
                                        : isEn
                                        ? 'Start Bot & Send'
                                        : 'Nyalakan Bot & Kirim'}
                                </span>
                            </button>
                        ) : null}
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default BotOfflinePromptModal;
