<?php

namespace App\Notifications;

use Carbon\Carbon;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class PasswordResetSucceededNotification extends Notification
{
    public function __construct(
        private readonly string $source = 'reset_link',
        private readonly ?string $ipAddress = null,
        private readonly ?Carbon $occurredAt = null,
    ) {
    }

    /**
     * Get the notification's delivery channels.
     *
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    /**
     * Build the mail representation of the notification.
     */
    public function toMail(object $notifiable): MailMessage
    {
        $isEn = app()->getLocale() === 'en';
        $displayName = $notifiable->staff_name ?: ($notifiable->name ?: 'User');
        $timestamp = ($this->occurredAt ?? now())->copy()->timezone('Asia/Jakarta')->format('d M Y, H:i:s') . ' WIB';
        $ipText = $this->ipAddress ?: '-';
        $methodLabel = $this->resolveSourceLabel($this->source, $isEn);

        if ($isEn) {
            return (new MailMessage)
                ->subject('Your Password Has Been Successfully Reset — Telunas Issue Tracker')
                ->greeting("Hello {$displayName},")
                ->line('Your password reset has succeeded. Your Telunas Issue Tracker account password has been updated.')
                ->line("• Method: {$methodLabel}")
                ->line("• Time: {$timestamp}")
                ->line("• IP Address: {$ipText}")
                ->line('Your previous password can no longer be used to sign in.')
                ->action('Sign In to Your Account', route('login'))
                ->line('If you did not perform this change, please contact the IT team immediately so we can secure your account.');
        }

        return (new MailMessage)
            ->subject('Reset Ulang Password Anda Berhasil — Telunas Issue Tracker')
            ->greeting("Halo {$displayName},")
            ->line('Reset ulang password Anda berhasil. Password akun Telunas Issue Tracker Anda telah diperbarui.')
            ->line("• Metode: {$methodLabel}")
            ->line("• Waktu: {$timestamp}")
            ->line("• Alamat IP: {$ipText}")
            ->line('Password lama Anda tidak dapat digunakan lagi untuk masuk ke sistem.')
            ->action('Masuk ke Akun Anda', route('login'))
            ->line('Jika Anda tidak merasa melakukan perubahan ini, segera hubungi tim IT agar akun Anda dapat diamankan.');
    }

    private function resolveSourceLabel(string $source, bool $isEn): string
    {
        return match ($source) {
            'profile_update' => $isEn ? 'Profile Password Update' : 'Pembaruan Password di Profil',
            'whatsapp_bot' => $isEn ? 'WhatsApp Bot Self-Service Reset' : 'Reset Mandiri via Bot WhatsApp',
            default => $isEn ? 'Email Password Reset Link' : 'Tautan Reset Password Email',
        };
    }
}
