export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        // We only instrument the Node.js runtime (server-side)
        await import('@/lib/otel-sdk');
    }
}
