import { defineConfig } from 'vite';
import laravel from 'laravel-vite-plugin';
import react from '@vitejs/plugin-react';

import os from 'os';

function getLocalIp() {
    const ifaces = os.networkInterfaces();
    const candidates = [];
    for (const name in ifaces) {
        if (/virtual|vbox|vmware|pseudo|loopback/i.test(name)) continue;
        for (const net of ifaces[name]) {
            if (net.family === 'IPv4' && !net.internal) {
                candidates.push({ name, address: net.address });
            }
        }
    }
    const priority = candidates.find(c => /^(ethernet|wi-fi|wlan|lan)$/i.test(c.name.trim())) || candidates[0];
    return priority ? priority.address : 'localhost';
}

const localIp = process.env.VITE_HMR_HOST || getLocalIp();

export default defineConfig({
    server: {
        host: '0.0.0.0',
        hmr: {
            host: localIp,
        },
        cors: true,
    },
    plugins: [
        laravel({
            input: 'resources/js/app.jsx',
            refresh: true,
        }),
        react(),
    ],
    build: {
        rolldownOptions: {
            output: {
                manualChunks(id) {
                    if (id.includes('node_modules')) {
                        if (
                            id.includes('/node_modules/react/') ||
                            id.includes('/node_modules/react-dom/') ||
                            id.includes('/node_modules/scheduler/') ||
                            id.includes('\\node_modules\\react\\') ||
                            id.includes('\\node_modules\\react-dom\\') ||
                            id.includes('\\node_modules\\scheduler\\')
                        ) {
                            return 'vendor-react';
                        }
                        if (id.includes('lucide-react')) {
                            return 'vendor-icons';
                        }
                    }
                },
            },
        },
        chunkSizeWarningLimit: 1500,
    },
});