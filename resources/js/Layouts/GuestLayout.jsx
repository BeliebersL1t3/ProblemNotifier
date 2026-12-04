import { Link } from '@inertiajs/react';
import { useLanguage } from '@/context/LanguageContext';

export default function GuestLayout({ children, leftBottomAction = null, rightSidePanel = null }) {
    const { lang, setLang } = useLanguage();
    const isEn = lang === 'en';

    const mainCard = (
        <div className="auth-clear-glass-card relative z-10 flex w-full max-w-4xl flex-col md:flex-row overflow-hidden rounded-3xl text-white">
            {/* Language Switcher (ID | EN) */}
            <div
                className="absolute top-3.5 right-3.5 z-30 flex items-center rounded-full border border-white/30 bg-white/15 p-0.5 text-[11px] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] backdrop-blur-md"
                role="group"
                aria-label={isEn ? 'Language switcher' : 'Pilih bahasa'}
            >
                <button
                    type="button"
                    onClick={() => setLang('id')}
                    className={`px-2.5 py-0.5 rounded-full transition-all cursor-pointer ${
                        lang === 'id'
                            ? 'bg-white/90 text-slate-900 shadow-sm'
                            : 'text-white/80 hover:text-white'
                    }`}
                >
                    ID
                </button>
                <button
                    type="button"
                    onClick={() => setLang('en')}
                    className={`px-2.5 py-0.5 rounded-full transition-all cursor-pointer ${
                        lang === 'en'
                            ? 'bg-white/90 text-slate-900 shadow-sm'
                            : 'text-white/80 hover:text-white'
                    }`}
                >
                    EN
                </button>
            </div>

            {/* Left Side: Branding */}
            <div className="relative z-10 flex flex-col items-center justify-center bg-white/[0.04] p-10 md:w-1/2 border-b md:border-b-0 md:border-r border-white/20">
                <div className="auth-logo-pearl-pill rounded-3xl px-7 py-4 transition-transform duration-300 hover:scale-[1.03]">
                    <img 
                        src="/logo.png" 
                        alt="Telunas Resorts" 
                        className="w-48 sm:w-52 object-contain drop-shadow-xs" 
                    />
                </div>
                <h2 className="mt-7 text-3xl font-bold text-white tracking-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.35)]">Issue Tracker</h2>
                <p className="mt-2.5 text-center text-sm text-white/80 leading-relaxed drop-shadow-[0_1px_4px_rgba(0,0,0,0.25)]">
                    {isEn
                        ? 'Welcome to the official Telunas Resorts maintenance and issue management system.'
                        : 'Selamat datang di sistem resmi pemeliharaan dan manajemen isu Telunas Resorts.'}
                </p>

                {leftBottomAction && (
                    <div className="mt-6 self-start md:mt-0 md:absolute md:bottom-3.5 md:left-3.5 z-20">
                        {leftBottomAction}
                    </div>
                )}
            </div>

            {/* Right Side: Form Content */}
            <div className="relative z-10 flex w-full flex-col justify-center p-8 pt-12 md:pt-12 md:w-1/2 md:p-12">
                {children}
            </div>
        </div>
    );

    return (
        <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden py-12 px-4 sm:px-6 lg:px-8">
            {/* Background Image with optical vibrancy for Clear Liquid Glass */}
            <div 
                className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
                style={{ 
                    backgroundImage: "url('/header-bg.jpg')",
                    filter: "blur(4px) brightness(0.58) saturate(1.22)",
                    transform: "scale(1.05)" // prevents white borders from the blur
                }}
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 bg-gradient-to-b from-slate-950/30 via-transparent to-slate-950/45"
            />

            {/* Content Container */}
            {rightSidePanel ? (
                <div className="relative z-10 flex w-full max-w-[1300px] flex-col xl:flex-row items-stretch justify-center gap-4">
                    <div className="flex flex-1 justify-center">
                        {mainCard}
                    </div>
                    <div className="w-full max-w-4xl mx-auto xl:mx-0 xl:w-[400px] shrink-0 flex">
                        {rightSidePanel}
                    </div>
                </div>
            ) : (
                mainCard
            )}
        </div>
    );
}
