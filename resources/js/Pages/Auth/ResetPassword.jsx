import InputError from '@/Components/InputError';
import InputLabel from '@/Components/InputLabel';
import PrimaryButton from '@/Components/PrimaryButton';
import TextInput from '@/Components/TextInput';
import GuestLayout from '@/Layouts/GuestLayout';
import { useLanguage } from '@/context/LanguageContext';
import { Head, useForm } from '@inertiajs/react';
import { AlertTriangle, KeyRound } from 'lucide-react';

export default function ResetPassword({ token, email }) {
    const { lang } = useLanguage();
    const isEn = lang === 'en';

    const { data, setData, post, processing, errors, reset } = useForm({
        token: token,
        email: email,
        password: '',
        password_confirmation: '',
    });

    const submit = (e) => {
        e.preventDefault();

        post(route('password.store'), {
            onFinish: () => reset('password', 'password_confirmation'),
        });
    };

    return (
        <GuestLayout>
            <Head title={isEn ? 'Reset Password' : 'Reset Ulang Password'} />

            <div className="mb-5 text-center">
                <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/30 bg-indigo-500/25 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-md">
                    <KeyRound className="h-5 w-5" />
                </div>
                <h1 className="text-lg font-bold text-white">
                    {isEn ? 'Create a New Password' : 'Buat Password Baru'}
                </h1>
                <p className="mt-1 text-xs text-white/75">
                    {isEn
                        ? 'Your new password must be different from your previous password.'
                        : 'Password baru tidak boleh sama dengan password lama Anda.'}
                </p>
            </div>

            {errors.password && (
                <div
                    role="alert"
                    className="mb-4 rounded-2xl border border-rose-300/45 bg-rose-500/20 p-3.5 text-xs text-rose-100 shadow-sm backdrop-blur-md"
                >
                    <div className="flex items-start gap-2.5">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-200" />
                        <div className="min-w-0 flex-1">
                            <p className="font-semibold text-white">
                                {isEn ? 'Password Cannot Be Used' : 'Password Tidak Dapat Digunakan'}
                            </p>
                            <p className="mt-0.5 leading-relaxed text-rose-100/95">{errors.password}</p>
                        </div>
                    </div>
                </div>
            )}

            <form onSubmit={submit} className="space-y-4">
                <div>
                    <InputLabel htmlFor="email" value="Email" />

                    <TextInput
                        id="email"
                        type="email"
                        name="email"
                        value={data.email}
                        className="mt-1 block w-full text-sm"
                        autoComplete="username"
                        onChange={(e) => setData('email', e.target.value)}
                    />

                    <InputError message={errors.email} className="mt-1.5" />
                </div>

                <div>
                    <InputLabel
                        htmlFor="password"
                        value={isEn ? 'New Password' : 'Password Baru'}
                    />

                    <TextInput
                        id="password"
                        type="password"
                        name="password"
                        value={data.password}
                        className="mt-1 block w-full text-sm"
                        autoComplete="new-password"
                        isFocused={true}
                        onChange={(e) => setData('password', e.target.value)}
                    />

                    <InputError message={errors.password} className="mt-1.5" />
                </div>

                <div>
                    <InputLabel
                        htmlFor="password_confirmation"
                        value={isEn ? 'Confirm New Password' : 'Konfirmasi Password Baru'}
                    />

                    <TextInput
                        type="password"
                        id="password_confirmation"
                        name="password_confirmation"
                        value={data.password_confirmation}
                        className="mt-1 block w-full text-sm"
                        autoComplete="new-password"
                        onChange={(e) =>
                            setData('password_confirmation', e.target.value)
                        }
                    />

                    <InputError
                        message={errors.password_confirmation}
                        className="mt-1.5"
                    />
                </div>

                <div className="pt-2">
                    <PrimaryButton
                        className="w-full justify-center rounded-xl py-2.5 bg-indigo-500/85 hover:bg-indigo-500 border border-white/30 text-white shadow-[0_10px_28px_rgba(79,70,229,0.45),inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-md"
                        disabled={processing}
                    >
                        {processing
                            ? (isEn ? 'Saving New Password...' : 'Menyimpan Password Baru...')
                            : (isEn ? 'Reset Password' : 'Simpan Password Baru')}
                    </PrimaryButton>
                </div>
            </form>
        </GuestLayout>
    );
}
