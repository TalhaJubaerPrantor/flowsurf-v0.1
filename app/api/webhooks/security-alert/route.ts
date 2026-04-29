import { NextResponse } from 'next/server'
import { sendSecurityAlert } from '@/lib/utils/email-alerts'

interface WebhookRecord {
    share_token: string
    success: boolean
    error_reason: string | null
    ip_address: string | null
    accessed_at: string
}

export async function POST(request: Request) {
    try {
        const body = await request.json()
        const record: WebhookRecord = body.record

        // Log the webhook event
        console.log('📨 Webhook received:', {
            token: record.share_token,
            success: record.success,
            error: record.error_reason
        })

        // Check for security concerns and send alerts

        // 1. Failed password attempts (potential brute force)
        if (!record.success && record.error_reason === 'INCORRECT_PASSWORD') {
            console.warn('⚠️ Failed password attempt detected')

            // Send email alert (async, don't await to avoid blocking webhook response)
            sendSecurityAlert({
                type: 'PASSWORD_ATTEMPT',
                severity: 'MEDIUM',
                share_token: record.share_token,
                ip_address: record.ip_address || undefined,
                details: `Failed password attempt from IP: ${record.ip_address || 'Unknown'}`,
                timestamp: record.accessed_at
            }).catch(err => console.error('Failed to send alert:', err))
        }

        // 2. Multiple failed attempts from same IP (detected in real-time)
        // Note: For more sophisticated detection, you'd query the database here
        // to check historical attempts from this IP

        // 3. Expired link access attempts (potential scanning)
        if (!record.success && record.error_reason === 'EXPIRED') {
            console.warn('⚠️ Attempt to access expired link')

            // Only alert if this seems suspicious (you could add logic to check frequency)
            // For now, just log it
        }

        // 4. Not found attempts (potential token guessing)
        if (!record.success && record.error_reason === 'NOT_FOUND') {
            console.warn('⚠️ Attempt to access non-existent share')

            // Could indicate someone is trying to guess share tokens
            // You might want to implement rate limiting here
        }

        return NextResponse.json({
            received: true,
            processed_at: new Date().toISOString()
        })
    } catch (error) {
        console.error('Error processing webhook:', error)
        // Still return 200 so Supabase doesn't retry
        return NextResponse.json({
            received: true,
            error: 'Processing failed'
        }, { status: 200 })
    }
}

// Verify webhook signature (optional but recommended for production)
// export async function verifyWebhookSignature(
//   request: Request
// ): Promise<boolean> {
//   const signature = request.headers.get('x-supabase-signature')
//   const webhookSecret = process.env.SUPABASE_WEBHOOK_SECRET
//
//   if (!signature || !webhookSecret) {
//     return false
//   }
//
//   // Implement signature verification using HMAC
//   // ...
//
//   return true
// }
