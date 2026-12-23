import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import axios from 'axios';
import {
    MessageSquare,
    Search,
    RotateCcw,
    Save,
    Send,
    Lock,
    Check,
    CheckCheck,
    AlertTriangle,
    Sparkles,
    Eye,
    Code2,
    Loader2,
    Bold,
    Italic,
    Strikethrough,
    RefreshCw,
} from 'lucide-react';
import {
    getCachedBotStatus,
    subscribeBotStatus,
    fetchBotStatusShared,
} from '@/services/botStatusCache';
import { BotOfflinePromptModal } from '@/Components/CampusFix/BotOfflinePromptModal';

/**
 * Mirrors backend WhatsAppTemplateService::renderBody 1:1 for instant live preview.
 */
function renderTemplatePreview(rawBody, sampleVars = {}) {
    let text = String(rawBody || '').replace(/\r\n?/g, '\n');

    // 1. Standalone full-line optional blocks
    text = text.replace(
        /^[ \t]*\{\{#([a-zA-Z0-9_]+)\}\}([^\n]*?)\{\{\/\1\}\}[ \t]*\n?/gm,
        (_, key, inner) => {
            const val = sampleVars[key] ?? '';
            return String(val).trim() === '' ? '' : `${inner}\n`;
        }
    );

    // 2. Remaining inline / multi-line optional blocks
    text = text.replace(
        /\{\{#([a-zA-Z0-9_]+)\}\}([\s\S]*?)\{\{\/\1\}\}/g,
        (_, key, inner) => {
            const val = sampleVars[key] ?? '';
            return String(val).trim() === '' ? '' : inner;
        }
    );

    // 3. Single-pass placeholder substitution
    text = text.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key) => {
        if (Object.prototype.hasOwnProperty.call(sampleVars, key)) {
            return String(sampleVars[key] ?? '');
        }
        return match;
    });

    // 4. Collapse 3+ blank lines and trim outer whitespace
    return text.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Safe React renderer for WhatsApp markdown (*bold*, _italic_, ~strike~, `mono`, https:// links).
 * Never uses dangerouslySetInnerHTML.
 */
function renderWhatsAppInline(line, keyPrefix) {
    const tokenRegex = /(https?:\/\/[^\s]+|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`)/g;
    const nodes = [];
    let lastIndex = 0;
    let match;
    let idx = 0;

    while ((match = tokenRegex.exec(line)) !== null) {
        if (match.index > lastIndex) {
            nodes.push(line.slice(lastIndex, match.index));
        }

        const token = match[0];
        const key = `${keyPrefix}-${idx++}`;

        if (/^https?:\/\//i.test(token)) {
            nodes.push(
                <span key={key} className="text-[#027eb5] dark:text-[#53bdeb] underline break-all">
                    {token}
                </span>
            );
        } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
            nodes.push(
                <strong key={key} className="font-bold">
                    {renderWhatsAppInline(token.slice(1, -1), `${key}-b`)}
                </strong>
            );
        } else if (token.startsWith('_') && token.endsWith('_') && token.length > 2) {
            nodes.push(
                <em key={key} className="italic">
                    {renderWhatsAppInline(token.slice(1, -1), `${key}-i`)}
                </em>
            );
        } else if (token.startsWith('~') && token.endsWith('~') && token.length > 2) {
            nodes.push(
                <del key={key} className="line-through opacity-85">
                    {renderWhatsAppInline(token.slice(1, -1), `${key}-s`)}
                </del>
            );
        } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
            nodes.push(
                <code key={key} className="font-mono text-[12px] px-1 py-0.5 rounded bg-black/10 dark:bg-white/10">
                    {token.slice(1, -1)}
                </code>
            );
        } else {
            nodes.push(token);
        }

        lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < line.length) {
        nodes.push(line.slice(lastIndex));
    }

    return nodes;
}

function renderWhatsAppFormattedText(text) {
    const lines = String(text || '').split('\n');
    return lines.map((line, i) => (
        <React.Fragment key={`ln-${i}`}>
            {line.length > 0 ? renderWhatsAppInline(line, `ln-${i}`) : '\u00A0'}
            {i < lines.length - 1 && <br />}
        </React.Fragment>
    ));
}

function formatShortTimestamp(isoString, isEn) {
    if (!isoString) return '';
    try {
        return new Date(isoString).toLocaleString(isEn ? 'en-GB' : 'id-ID', {
            timeZone: 'Asia/Jakarta',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return isoString;
    }
}

export function WhatsAppTemplatesTab({ isDark, lang, showToast }) {
    const isEn = lang !== 'id';
    const [categories, setCategories] = useState([]);
    const [templates, setTemplates] = useState([]);
    const [adminPhone, setAdminPhone] = useState('');
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');

    const [activeCategory, setActiveCategory] = useState('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedKey, setSelectedKey] = useState(null);
    const [draftBody, setDraftBody] = useState('');
    const [draftEnabled, setDraftEnabled] = useState(true);
    const [previewMode, setPreviewMode] = useState('formatted'); // 'formatted' | 'raw'
    const [includeOptionalPreview, setIncludeOptionalPreview] = useState(true);

    const [saving, setSaving] = useState(false);
    const [togglingKey, setTogglingKey] = useState(null);
    const [resetting, setResetting] = useState(false);
    const [resettingAll, setResettingAll] = useState(false);
    const [sendingTest, setSendingTest] = useState(false);
    const [botStatus, setBotStatus] = useState(() => getCachedBotStatus());
    const [botOfflineModalOpen, setBotOfflineModalOpen] = useState(false);

    const textareaRef = useRef(null);

    const fetchTemplates = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const res = await axios.get('/api/whatsapp-templates');
            if (res.data?.success) {
                const cats = Array.isArray(res.data.categories) ? res.data.categories : [];
                const list = Array.isArray(res.data.templates) ? res.data.templates : [];
                setCategories(cats);
                setTemplates(list);
                setAdminPhone(res.data.admin_whatsapp || '');
                setSelectedKey((prev) => {
                    if (prev && list.some((t) => t.key === prev)) return prev;
                    return list[0]?.key || null;
                });
            } else {
                setLoadError(res.data?.message || (isEn ? 'Failed loading templates.' : 'Gagal memuat daftar template WA.'));
            }
        } catch (err) {
            console.error('[WhatsAppTemplatesTab] Failed fetching templates:', err);
            setLoadError(
                err.response?.data?.message ||
                    (isEn ? 'Failed loading WhatsApp templates.' : 'Gagal memuat template pesan WhatsApp.')
            );
        } finally {
            setLoading(false);
        }
    }, [isEn]);

    useEffect(() => {
        fetchTemplates();
    }, [fetchTemplates]);

    useEffect(() => {
        const cached = getCachedBotStatus();
        if (cached) {
            setBotStatus(cached);
        }
        const unsubscribe = subscribeBotStatus((data) => {
            setBotStatus(data);
        });
        fetchBotStatusShared({ force: false }).then((data) => {
            if (data) setBotStatus(data);
        });
        return () => unsubscribe();
    }, []);

    const selectedTemplate = useMemo(
        () => templates.find((t) => t.key === selectedKey) || null,
        [templates, selectedKey]
    );

    useEffect(() => {
        if (selectedTemplate) {
            setDraftBody(selectedTemplate.body || '');
            setDraftEnabled(Boolean(selectedTemplate.is_enabled));
        }
    }, [selectedTemplate?.key]); // eslint-disable-line react-hooks/exhaustive-deps

    const isDirty = useMemo(() => {
        if (!selectedTemplate) return false;
        const normDraft = String(draftBody || '').replace(/\r\n?/g, '\n');
        const normSaved = String(selectedTemplate.body || '').replace(/\r\n?/g, '\n');
        return normDraft !== normSaved || Boolean(draftEnabled) !== Boolean(selectedTemplate.is_enabled);
    }, [selectedTemplate, draftBody, draftEnabled]);

    const missingRequiredVars = useMemo(() => {
        if (!selectedTemplate) return [];
        const reqs = Array.isArray(selectedTemplate.required_vars) ? selectedTemplate.required_vars : [];
        return reqs.filter((v) => !String(draftBody || '').includes(`{{${v}}}`));
    }, [selectedTemplate, draftBody]);

    const stats = useMemo(() => {
        const customized = templates.filter((t) => t.is_customized).length;
        const disabled = templates.filter((t) => !t.is_enabled).length;
        return { total: templates.length, customized, disabled };
    }, [templates]);

    const categoryCounts = useMemo(() => {
        const map = { all: templates.length };
        templates.forEach((t) => {
            map[t.category] = (map[t.category] || 0) + 1;
        });
        return map;
    }, [templates]);

    const filteredTemplates = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return templates.filter((t) => {
            if (activeCategory !== 'all' && t.category !== activeCategory) return false;
            if (!q) return true;
            return (
                String(t.name_id || '').toLowerCase().includes(q) ||
                String(t.name_en || '').toLowerCase().includes(q) ||
                String(t.key || '').toLowerCase().includes(q) ||
                String(t.recipient_id || '').toLowerCase().includes(q) ||
                String(t.description_id || '').toLowerCase().includes(q)
            );
        });
    }, [templates, activeCategory, searchQuery]);

    const sampleVars = useMemo(() => {
        if (!selectedTemplate) return {};
        const map = {};
        (selectedTemplate.variables || []).forEach((v) => {
            map[v.key] = v.optional && !includeOptionalPreview ? '' : (v.sample || '');
        });
        return map;
    }, [selectedTemplate, includeOptionalPreview]);

    const livePreviewText = useMemo(() => {
        if (!selectedTemplate) return '';
        return renderTemplatePreview(draftBody, sampleVars);
    }, [selectedTemplate, draftBody, sampleVars]);

    const currentWibClock = useMemo(() => {
        try {
            return new Date().toLocaleTimeString('en-GB', {
                timeZone: 'Asia/Jakarta',
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch {
            return '14:15';
        }
    }, [selectedKey, livePreviewText]); // eslint-disable-line react-hooks/exhaustive-deps

    const selectTemplateSafely = (nextKey) => {
        if (nextKey === selectedKey) return;
        if (isDirty) {
            const ok = window.confirm(
                isEn
                    ? 'You have unsaved changes on this template. Switch and discard changes?'
                    : 'Ada perubahan yang belum disimpan pada template ini. Pindah tanpa menyimpan?'
            );
            if (!ok) return;
        }
        setSelectedKey(nextKey);
    };

    const insertAtCursor = (snippet) => {
        const el = textareaRef.current;
        if (!el) {
            setDraftBody((prev) => `${prev}${snippet}`);
            return;
        }
        const start = el.selectionStart ?? draftBody.length;
        const end = el.selectionEnd ?? draftBody.length;
        const next = `${draftBody.slice(0, start)}${snippet}${draftBody.slice(end)}`;
        setDraftBody(next);
        requestAnimationFrame(() => {
            el.focus();
            const pos = start + snippet.length;
            el.setSelectionRange(pos, pos);
        });
    };

    const wrapSelection = (marker) => {
        const el = textareaRef.current;
        if (!el) return;
        const start = el.selectionStart ?? 0;
        const end = el.selectionEnd ?? 0;
        const selected = draftBody.slice(start, end) || (isEn ? 'text' : 'teks');
        const wrapped = `${marker}${selected}${marker}`;
        const next = `${draftBody.slice(0, start)}${wrapped}${draftBody.slice(end)}`;
        setDraftBody(next);
        requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(start + marker.length, start + marker.length + selected.length);
        });
    };

    const replaceTemplateInState = (updated) => {
        setTemplates((prev) => prev.map((t) => (t.key === updated.key ? updated : t)));
        if (updated.key === selectedKey) {
            setDraftBody(updated.body || '');
            setDraftEnabled(Boolean(updated.is_enabled));
        }
    };

    const handleSave = async () => {
        if (!selectedTemplate || missingRequiredVars.length > 0) return;
        setSaving(true);
        try {
            const res = await axios.put(`/api/whatsapp-templates/${selectedTemplate.key}`, {
                body: draftBody,
                is_enabled: selectedTemplate.can_disable ? Boolean(draftEnabled) : true,
            });
            if (res.data?.success && res.data?.template) {
                replaceTemplateInState(res.data.template);
                showToast?.(res.data.message || (isEn ? 'Template saved.' : 'Template berhasil disimpan.'));
            } else {
                showToast?.(res.data?.message || (isEn ? 'Failed to save template.' : 'Gagal menyimpan template.'), true);
            }
        } catch (err) {
            console.error('[WhatsAppTemplatesTab] Save failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed saving template.' : 'Gagal menyimpan template.'), true);
        } finally {
            setSaving(false);
        }
    };

    const handleQuickToggle = async (tpl, e) => {
        e?.stopPropagation?.();
        if (!tpl.can_disable) return;
        const nextEnabled = !tpl.is_enabled;
        setTogglingKey(tpl.key);
        try {
            const res = await axios.patch(`/api/whatsapp-templates/${tpl.key}/toggle`, {
                is_enabled: nextEnabled,
            });
            if (res.data?.success && res.data?.template) {
                replaceTemplateInState(res.data.template);
                showToast?.(res.data.message);
            } else {
                showToast?.(res.data?.message || (isEn ? 'Failed updating status.' : 'Gagal mengubah status.'), true);
            }
        } catch (err) {
            console.error('[WhatsAppTemplatesTab] Toggle failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed updating status.' : 'Gagal mengubah status.'), true);
        } finally {
            setTogglingKey(null);
        }
    };

    const handleResetOne = async () => {
        if (!selectedTemplate) return;
        const ok = window.confirm(
            isEn
                ? `Reset "${selectedTemplate.name_en}" back to the default message format?`
                : `Kembalikan "${selectedTemplate.name_id}" ke format bawaan sistem?`
        );
        if (!ok) return;
        setResetting(true);
        try {
            const res = await axios.post(`/api/whatsapp-templates/${selectedTemplate.key}/reset`);
            if (res.data?.success && res.data?.template) {
                replaceTemplateInState(res.data.template);
                showToast?.(res.data.message);
            } else {
                showToast?.(res.data?.message || (isEn ? 'Failed resetting template.' : 'Gagal mereset template.'), true);
            }
        } catch (err) {
            console.error('[WhatsAppTemplatesTab] Reset failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed resetting template.' : 'Gagal mereset template.'), true);
        } finally {
            setResetting(false);
        }
    };

    const handleResetAll = async () => {
        const ok = window.confirm(
            isEn
                ? 'Reset ALL WhatsApp templates back to system defaults and re-enable them?'
                : 'Kembalikan SEMUA template pesan WA ke format bawaan sistem dan aktifkan kembali?'
        );
        if (!ok) return;
        setResettingAll(true);
        try {
            const res = await axios.post('/api/whatsapp-templates/reset-all');
            if (res.data?.success && Array.isArray(res.data?.templates)) {
                setTemplates(res.data.templates);
                const cur = res.data.templates.find((t) => t.key === selectedKey);
                if (cur) {
                    setDraftBody(cur.body || '');
                    setDraftEnabled(Boolean(cur.is_enabled));
                }
                showToast?.(res.data.message);
            } else {
                showToast?.(res.data?.message || (isEn ? 'Failed resetting templates.' : 'Gagal mereset semua template.'), true);
            }
        } catch (err) {
            console.error('[WhatsAppTemplatesTab] Reset all failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed resetting templates.' : 'Gagal mereset semua template.'), true);
        } finally {
            setResettingAll(false);
        }
    };

    const executeTestSend = useCallback(async () => {
        if (!selectedTemplate) return;
        setSendingTest(true);
        try {
            const res = await axios.post(`/api/whatsapp-templates/${selectedTemplate.key}/test-send`, {
                body: draftBody,
            });
            if (res.data?.success) {
                showToast?.(res.data.message);
            } else if (res.data?.bot_offline) {
                const fresh = await fetchBotStatusShared({ force: true });
                setBotStatus(fresh);
                setBotOfflineModalOpen(true);
            } else {
                showToast?.(res.data?.message || (isEn ? 'Failed sending test message.' : 'Gagal mengirim tes pesan WA.'), true);
            }
        } catch (err) {
            console.error('[WhatsAppTemplatesTab] Test send failed:', err);
            showToast?.(err.response?.data?.message || (isEn ? 'Failed sending test message.' : 'Gagal mengirim tes pesan WA.'), true);
        } finally {
            setSendingTest(false);
        }
    }, [selectedTemplate, draftBody, showToast, isEn]);

    const handleTestSend = async () => {
        if (!selectedTemplate) return;
        setSendingTest(true);
        try {
            const latestBotStatus = await fetchBotStatusShared({ force: true });
            setBotStatus(latestBotStatus);
            if (!latestBotStatus?.connected) {
                setSendingTest(false);
                setBotOfflineModalOpen(true);
                return;
            }
        } catch (err) {
            console.error('[WhatsAppTemplatesTab] Failed checking bot status before test send:', err);
        }
        await executeTestSend();
    };

    if (loading) {
        return (
            <div className="rounded-2xl border p-12 flex flex-col items-center justify-center gap-3 liquid-glass-card">
                <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
                <p className={`text-sm font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {isEn ? 'Loading WhatsApp message templates...' : 'Memuat seluruh template pesan WhatsApp...'}
                </p>
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="rounded-2xl border p-8 flex flex-col items-center justify-center gap-3 liquid-glass-card">
                <AlertTriangle className="h-7 w-7 text-rose-500" />
                <p className={`text-sm font-medium text-center ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>{loadError}</p>
                <button
                    type="button"
                    onClick={fetchTemplates}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white cursor-pointer"
                >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Retry' : 'Coba Lagi'}</span>
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {/* Top Summary & Filter Toolbar */}
            <div className="rounded-2xl border p-4 sm:p-5 space-y-3.5 liquid-glass-card">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <MessageSquare className="h-4 w-4 text-emerald-500" />
                            <h2 className={`text-base font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {isEn ? 'WhatsApp Message Templates' : 'Kustomisasi Pesan WhatsApp'}
                            </h2>
                            <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border tabular-nums ${
                                    isDark
                                        ? 'bg-slate-800/80 border-slate-700 text-slate-300'
                                        : 'bg-slate-100 border-slate-200 text-slate-700'
                                }`}
                            >
                                {stats.total} template • {stats.customized} {isEn ? 'custom' : 'dikustomisasi'} • {stats.disabled}{' '}
                                {isEn ? 'disabled' : 'nonaktif'}
                            </span>
                        </div>
                        <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {isEn
                                ? 'Edit every WhatsApp notification format, toggle active/inactive, preview live bubbles, and test directly to your WhatsApp.'
                                : 'Ubah seluruh format teks pesan WA, aktif/nonaktifkan per jenis notifikasi, lihat pratinjau live bubble WA, dan tes kirim langsung ke WA Anda.'}
                        </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <div className="relative flex-1 sm:flex-none sm:w-60">
                            <Search className={`h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={isEn ? 'Search template...' : 'Cari nama atau key template...'}
                                className={`w-full pl-8 pr-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-emerald-500/40 ${
                                    isDark
                                        ? 'bg-slate-900/70 border-slate-700 text-slate-100 placeholder:text-slate-500'
                                        : 'bg-white border-slate-300 text-slate-800 placeholder:text-slate-400'
                                }`}
                            />
                        </div>
                        <button
                            type="button"
                            onClick={handleResetAll}
                            disabled={resettingAll || (stats.customized === 0 && stats.disabled === 0)}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                isDark
                                    ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                    : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
                            }`}
                        >
                            {resettingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                            <span>{isEn ? 'Reset All' : 'Reset Semua'}</span>
                        </button>
                    </div>
                </div>

                {/* Category Filter Pills */}
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                    <button
                        type="button"
                        onClick={() => setActiveCategory('all')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border shrink-0 transition-colors cursor-pointer ${
                            activeCategory === 'all'
                                ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                : isDark
                                    ? 'bg-slate-900/60 border-slate-700 text-slate-300 hover:text-white'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                    >
                        {isEn ? 'All' : 'Semua'} ({categoryCounts.all || 0})
                    </button>
                    {categories.map((cat) => (
                        <button
                            key={cat.id}
                            type="button"
                            onClick={() => setActiveCategory(cat.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border shrink-0 transition-colors cursor-pointer ${
                                activeCategory === cat.id
                                    ? 'bg-emerald-600 border-emerald-500 text-white keep-white'
                                    : isDark
                                        ? 'bg-slate-900/60 border-slate-700 text-slate-300 hover:text-white'
                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                            {isEn ? cat.label_en : cat.label_id} ({categoryCounts[cat.id] || 0})
                        </button>
                    ))}
                </div>
            </div>

            {/* 3-Column Split View: List | Editor | Live WhatsApp Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* LEFT: Template Selector */}
                <div className="lg:col-span-3 rounded-2xl border overflow-hidden liquid-glass-card">
                    <div
                        className={`px-3.5 py-2.5 border-b text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between ${
                            isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'
                        }`}
                    >
                        <span>{isEn ? 'Templates' : 'Daftar Template'}</span>
                        <span className="tabular-nums">{filteredTemplates.length}</span>
                    </div>
                    <div className="max-h-[420px] lg:max-h-[700px] overflow-y-auto p-2 space-y-1">
                        {filteredTemplates.length === 0 ? (
                            <p className={`text-xs text-center py-8 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isEn ? 'No matching templates.' : 'Tidak ada template yang cocok.'}
                            </p>
                        ) : (
                            filteredTemplates.map((tpl) => {
                                const isSelected = tpl.key === selectedKey;
                                return (
                                    <div
                                        key={tpl.key}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => selectTemplateSafely(tpl.key)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                selectTemplateSafely(tpl.key);
                                            }
                                        }}
                                        className={`w-full text-left rounded-xl p-2.5 border transition-colors cursor-pointer ${
                                            isSelected
                                                ? isDark
                                                    ? 'bg-emerald-950/60 border-emerald-500/60 text-white'
                                                    : 'bg-emerald-50 border-emerald-400 text-slate-900'
                                                : isDark
                                                    ? 'bg-transparent border-transparent hover:bg-slate-800/60 text-slate-200'
                                                    : 'bg-transparent border-transparent hover:bg-slate-100 text-slate-800'
                                        } ${!tpl.is_enabled ? 'opacity-65' : ''}`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <span className="text-xs font-semibold leading-snug truncate">
                                                        {isEn ? tpl.name_en : tpl.name_id}
                                                    </span>
                                                    {tpl.is_customized && (
                                                        <span
                                                            className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"
                                                            title={isEn ? 'Customized' : 'Sudah dikustomisasi'}
                                                        />
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                                    <span
                                                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium ${
                                                            isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-200/70 text-slate-600'
                                                        }`}
                                                    >
                                                        {isEn ? tpl.recipient_en : tpl.recipient_id}
                                                    </span>
                                                    {!tpl.is_enabled && (
                                                        <span className="text-[10px] px-1.5 py-0.5 rounded-md font-semibold bg-rose-500/15 text-rose-500">
                                                            {isEn ? 'Off' : 'Nonaktif'}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>

                                            {tpl.can_disable ? (
                                                <button
                                                    type="button"
                                                    onClick={(e) => handleQuickToggle(tpl, e)}
                                                    disabled={togglingKey === tpl.key}
                                                    title={tpl.is_enabled ? (isEn ? 'Disable template' : 'Nonaktifkan pesan ini') : (isEn ? 'Enable template' : 'Aktifkan pesan ini')}
                                                    className={`relative w-9 h-5 rounded-full transition-colors shrink-0 mt-0.5 cursor-pointer disabled:opacity-50 ${
                                                        tpl.is_enabled ? 'bg-emerald-500' : isDark ? 'bg-slate-700' : 'bg-slate-300'
                                                    }`}
                                                >
                                                    <span
                                                        className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${
                                                            tpl.is_enabled ? 'left-[18px]' : 'left-0.5'
                                                        }`}
                                                    />
                                                </button>
                                            ) : (
                                                <span
                                                    className={`shrink-0 mt-0.5 p-1 rounded-md ${
                                                        isDark ? 'text-amber-400/80' : 'text-amber-600'
                                                    }`}
                                                    title={isEn ? 'Required security template (always on)' : 'Template keamanan wajib (selalu aktif)'}
                                                >
                                                    <Lock className="h-3 w-3" />
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>

                {/* MIDDLE: Editor */}
                {selectedTemplate ? (
                    <div className="lg:col-span-5 rounded-2xl border p-4 sm:p-5 space-y-4 liquid-glass-card">
                        {/* Template Heading + Enable Switch */}
                        <div className={`flex items-start justify-between gap-3 pb-3 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                            <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className={`text-sm sm:text-base font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                        {isEn ? selectedTemplate.name_en : selectedTemplate.name_id}
                                    </h3>
                                    {selectedTemplate.is_customized && (
                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                                            {isEn ? 'Custom' : 'Kustom'}
                                        </span>
                                    )}
                                    {isDirty && (
                                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-sky-500/15 text-sky-500 border border-sky-500/30">
                                            {isEn ? 'Unsaved' : 'Belum disimpan'}
                                        </span>
                                    )}
                                </div>
                                <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {isEn ? selectedTemplate.description_en : selectedTemplate.description_id}
                                </p>
                                <div className={`text-[10px] mt-1.5 flex items-center gap-2 flex-wrap ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    <span className="font-mono">{selectedTemplate.key}</span>
                                    {selectedTemplate.updated_by_name && selectedTemplate.updated_at && (
                                        <span>
                                            • {isEn ? 'Updated by' : 'Diubah oleh'} {selectedTemplate.updated_by_name} (
                                            {formatShortTimestamp(selectedTemplate.updated_at, isEn)})
                                        </span>
                                    )}
                                </div>
                            </div>

                            {selectedTemplate.can_disable ? (
                                <label className="flex items-center gap-2 shrink-0 cursor-pointer select-none">
                                    <span className={`text-[11px] font-semibold ${draftEnabled ? 'text-emerald-500' : 'text-rose-500'}`}>
                                        {draftEnabled ? (isEn ? 'On' : 'Aktif') : (isEn ? 'Off' : 'Nonaktif')}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setDraftEnabled((prev) => !prev)}
                                        className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                                            draftEnabled ? 'bg-emerald-500' : isDark ? 'bg-slate-700' : 'bg-slate-300'
                                        }`}
                                    >
                                        <span
                                            className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
                                                draftEnabled ? 'left-[22px]' : 'left-0.5'
                                            }`}
                                        />
                                    </button>
                                </label>
                            ) : (
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold border shrink-0 ${
                                        isDark
                                            ? 'bg-amber-950/50 border-amber-500/30 text-amber-300'
                                            : 'bg-amber-50 border-amber-200 text-amber-700'
                                    }`}
                                >
                                    <Lock className="h-3 w-3" />
                                    <span>{isEn ? 'Always On' : 'Wajib Aktif'}</span>
                                </span>
                            )}
                        </div>

                        {/* Missing Required Variables Warning */}
                        {missingRequiredVars.length > 0 && (
                            <div
                                className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                                    isDark
                                        ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                                        : 'bg-rose-50 border-rose-200 text-rose-800'
                                }`}
                            >
                                <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
                                <span>
                                    {isEn ? 'Missing required variable(s): ' : 'Variabel wajib tidak boleh dihapus: '}
                                    <strong className="font-mono">{missingRequiredVars.map((v) => `{{${v}}}`).join(', ')}</strong>
                                </span>
                            </div>
                        )}

                        {/* Formatting Toolbar + Textarea */}
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={() => wrapSelection('*')}
                                        className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                                            isDark
                                                ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700'
                                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                        }`}
                                        title={isEn ? 'Bold (*text*)' : 'Tebal (*teks*)'}
                                    >
                                        <Bold className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => wrapSelection('_')}
                                        className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                                            isDark
                                                ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700'
                                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                        }`}
                                        title={isEn ? 'Italic (_text_)' : 'Miring (_teks_)'}
                                    >
                                        <Italic className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => wrapSelection('~')}
                                        className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                                            isDark
                                                ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700'
                                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                        }`}
                                        title={isEn ? 'Strikethrough (~text~)' : 'Coret (~teks~)'}
                                    >
                                        <Strikethrough className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                                <span
                                    className={`text-[11px] tabular-nums ${
                                        draftBody.length > 3800 ? 'text-rose-500 font-semibold' : isDark ? 'text-slate-400' : 'text-slate-500'
                                    }`}
                                >
                                    {draftBody.length} / 4000
                                </span>
                            </div>

                            <textarea
                                ref={textareaRef}
                                value={draftBody}
                                onChange={(e) => setDraftBody(e.target.value)}
                                maxLength={4000}
                                rows={12}
                                className={`w-full min-h-[260px] rounded-xl border p-3 text-xs sm:text-[13px] font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-y ${
                                    isDark
                                        ? 'bg-slate-950/70 border-slate-700 text-slate-100'
                                        : 'bg-white border-slate-300 text-slate-900'
                                }`}
                            />
                        </div>

                        {/* Clickable Variable Chips */}
                        <div className="space-y-2">
                            <div className={`text-[11px] font-semibold flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                                <span>{isEn ? 'Click a variable to insert at cursor:' : 'Klik variabel untuk menyisipkan ke posisi kursor:'}</span>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {(selectedTemplate.variables || []).map((v) => {
                                    const isRequired = Boolean(v.required);
                                    const isOptional = Boolean(v.optional);
                                    const snippet = isOptional ? `{{#${v.key}}}${v.label}: {{${v.key}}}{{/${v.key}}}` : `{{${v.key}}}`;
                                    return (
                                        <button
                                            key={v.key}
                                            type="button"
                                            onClick={() => insertAtCursor(isOptional ? snippet : `{{${v.key}}}`)}
                                            title={
                                                isOptional
                                                    ? `${v.label} (opsional — klik untuk blok {{#${v.key}}}...{{/${v.key}}})`
                                                    : `${v.label} (${isRequired ? 'wajib' : 'contoh'}: ${v.sample})`
                                            }
                                            className={`px-2 py-1 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer ${
                                                isRequired
                                                    ? isDark
                                                        ? 'bg-amber-950/50 border-amber-500/40 text-amber-300 hover:bg-amber-900/60'
                                                        : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                                                    : isOptional
                                                        ? isDark
                                                            ? 'bg-sky-950/40 border-sky-500/30 text-sky-300 hover:bg-sky-900/50'
                                                            : 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                                                        : isDark
                                                            ? 'bg-slate-800 border-slate-700 text-emerald-300 hover:bg-slate-700'
                                                            : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                                            }`}
                                        >
                                            {`{{${v.key}}}`}
                                            {isRequired ? '*' : isOptional ? '?' : ''}
                                        </button>
                                    );
                                })}
                            </div>
                            <p className={`text-[10px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {isEn ? (
                                    <>
                                        <strong>*</strong> required • <strong>?</strong> optional (wrap with{' '}
                                        <code className="font-mono">{'{{#var}}...{{/var}}'}</code> so empty fields hide automatically).
                                    </>
                                ) : (
                                    <>
                                        <strong>*</strong> wajib • <strong>?</strong> opsional (bungkus dengan{' '}
                                        <code className="font-mono">{'{{#var}}...{{/var}}'}</code> agar baris otomatis disembunyikan bila datanya kosong).
                                    </>
                                )}
                            </p>
                        </div>

                        {/* Action Buttons */}
                        <div className={`flex flex-wrap items-center gap-2 pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={saving || missingRequiredVars.length > 0 || !draftBody.trim()}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white keep-white transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                <span>{isEn ? 'Save Template' : 'Simpan Template'}</span>
                            </button>

                            <button
                                type="button"
                                onClick={handleResetOne}
                                disabled={resetting || (!selectedTemplate.is_customized && selectedTemplate.is_enabled)}
                                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                    isDark
                                        ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                                        : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
                                }`}
                            >
                                {resetting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                                <span>{isEn ? 'Reset Default' : 'Reset ke Default'}</span>
                            </button>

                            <button
                                type="button"
                                onClick={handleTestSend}
                                disabled={sendingTest || !adminPhone}
                                title={
                                    !adminPhone
                                        ? isEn
                                            ? 'Set your WhatsApp number in Profile first'
                                            : 'Atur nomor WA Anda di halaman Profil terlebih dahulu'
                                        : botStatus !== null && !botStatus.connected
                                            ? isEn
                                                ? 'WA Bot is offline — click to start the bot and send test'
                                                : 'Bot WA sedang mati — klik untuk menyalakan bot dan kirim tes'
                                            : `${isEn ? 'Send test message to' : 'Kirim contoh pesan ke'} +${adminPhone}`
                                }
                                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed sm:ml-auto ${
                                    isDark
                                        ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-300'
                                        : 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-700'
                                }`}
                            >
                                {sendingTest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                                <span>{isEn ? 'Send Test to My WA' : 'Kirim Tes ke WA Saya'}</span>
                                {adminPhone && botStatus !== null && !botStatus.connected && (
                                    <span
                                        className="w-2 h-2 rounded-full bg-rose-500 shrink-0"
                                        aria-hidden="true"
                                    />
                                )}
                            </button>
                        </div>

                        {!adminPhone && (
                            <p className="text-[11px] text-amber-500">
                                {isEn
                                    ? 'Tip: Add your WhatsApp number on your Profile page to enable test-sending.'
                                    : 'Tip: Isi nomor WhatsApp Anda di halaman Profil untuk mencoba kirim tes langsung.'}
                            </p>
                        )}
                    </div>
                ) : null}

                {/* RIGHT: Live WhatsApp Bubble Preview */}
                {selectedTemplate ? (
                    <div className="lg:col-span-4 rounded-2xl border overflow-hidden liquid-glass-card">
                        <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                            <span className={`text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                                {isEn ? 'Live WhatsApp Preview' : 'Live Preview WhatsApp'}
                            </span>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => setPreviewMode('formatted')}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                                        previewMode === 'formatted'
                                            ? 'bg-emerald-600 text-white keep-white'
                                            : isDark
                                                ? 'text-slate-400 hover:bg-slate-800'
                                                : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    <Eye className="h-3 w-3" />
                                    <span>{isEn ? 'Preview' : 'Preview'}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPreviewMode('raw')}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                                        previewMode === 'raw'
                                            ? 'bg-emerald-600 text-white keep-white'
                                            : isDark
                                                ? 'text-slate-400 hover:bg-slate-800'
                                                : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    <Code2 className="h-3 w-3" />
                                    <span>{isEn ? 'Raw' : 'Teks'}</span>
                                </button>
                            </div>
                        </div>

                        {/* WhatsApp Chat Header */}
                        <div className="bg-[#075e54] dark:bg-[#202c33] px-4 py-2.5 flex items-center gap-2.5 text-white">
                            <div className="w-8 h-8 rounded-full bg-emerald-500/30 border border-white/30 flex items-center justify-center shrink-0 text-xs font-bold">
                                TB
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold leading-tight truncate">Telunas Tracker Bot</div>
                                <div className="text-[10px] text-emerald-100/85 leading-tight flex items-center gap-1">
                                    <Check className="h-2.5 w-2.5" />
                                    <span>{isEn ? selectedTemplate.recipient_en : selectedTemplate.recipient_id}</span>
                                </div>
                            </div>
                        </div>

                        {/* WhatsApp Chat Background + Bubble */}
                        <div
                            className={`p-4 min-h-[340px] relative ${
                                isDark ? 'bg-[#0b141a]' : 'bg-[#efeae2]'
                            }`}
                            style={{
                                backgroundImage: isDark
                                    ? 'radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px)'
                                    : 'radial-gradient(rgba(11,20,26,0.05) 1px, transparent 1px)',
                                backgroundSize: '18px 18px',
                            }}
                        >
                            {!draftEnabled && (
                                <div className="mb-3 px-3 py-2 rounded-xl bg-rose-600/90 text-white text-[11px] font-semibold flex items-center gap-2 shadow-sm">
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                    <span>
                                        {isEn
                                            ? 'This notification is currently disabled — WhatsApp messages will be skipped.'
                                            : 'Notifikasi ini sedang NONAKTIF — pesan WA tidak akan dikirim sampai diaktifkan kembali.'}
                                    </span>
                                </div>
                            )}

                            <div
                                className={`max-w-full rounded-xl rounded-tl-xs px-3 py-2.5 shadow-sm border text-[12.5px] leading-[1.45] break-words ${
                                    isDark
                                        ? 'bg-[#202c33] border-white/5 text-[#e9edef]'
                                        : 'bg-white border-black/5 text-[#111b21]'
                                } ${!draftEnabled ? 'opacity-60' : ''}`}
                            >
                                {previewMode === 'formatted' ? (
                                    <div>{renderWhatsAppFormattedText(livePreviewText)}</div>
                                ) : (
                                    <pre className="whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed">{livePreviewText}</pre>
                                )}
                                <div
                                    className={`mt-1.5 flex items-center justify-end gap-1 text-[10px] ${
                                        isDark ? 'text-[#8696a0]' : 'text-[#667781]'
                                    }`}
                                >
                                    <span className="tabular-nums">{currentWibClock}</span>
                                    <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />
                                </div>
                            </div>

                            {/* Optional Field Simulation Toggle */}
                            {(selectedTemplate.variables || []).some((v) => v.optional) && (
                                <label
                                    className={`mt-3 inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer select-none border ${
                                        isDark
                                            ? 'bg-[#202c33]/90 border-white/10 text-slate-300'
                                            : 'bg-white/90 border-black/10 text-slate-600'
                                    }`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={includeOptionalPreview}
                                        onChange={(e) => setIncludeOptionalPreview(e.target.checked)}
                                        className="rounded border-slate-400 text-emerald-600 focus:ring-emerald-500 h-3 w-3"
                                    />
                                    <span>
                                        {isEn ? 'Show optional fields in preview' : 'Tampilkan field opsional pada preview'}
                                    </span>
                                </label>
                            )}
                        </div>
                    </div>
                ) : null}
            </div>

            <BotOfflinePromptModal
                open={botOfflineModalOpen}
                onOpenChange={setBotOfflineModalOpen}
                botStatus={botStatus}
                isDark={isDark}
                lang={lang}
                recipientLabel={adminPhone ? `+${adminPhone}` : ''}
                onBotReadyAndContinue={executeTestSend}
            />
        </div>
    );
}
