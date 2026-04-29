import { sendSecurityAlert } from '../lib/utils/email-alerts'

async function testEmail() {
    console.log('🧪 Testing email configuration...\n')
    console.log('Recipient:', process.env.ADMIN_EMAIL || 'flowsurf.dev@gmail.com')
    console.log('Sender:', process.env.GMAIL_USER)
    console.log('')

    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        console.error('❌ Missing environment variables!')
        console.error('Please set GMAIL_USER and GMAIL_APP_PASSWORD in .env.local')
        process.exit(1)
    }

    console.log('📧 Sending test alert...')

    const result = await sendSecurityAlert({
        type: 'PASSWORD_ATTEMPT',
        severity: 'MEDIUM',
        share_token: 'test_token_123',
        ip_address: '192.168.1.1',
        details: 'This is a test alert to verify your Gmail configuration is working correctly.',
        timestamp: new Date().toISOString()
    })

    if (result) {
        console.log('\n✅ Test email sent successfully!')
        console.log('Check your inbox at:', process.env.ADMIN_EMAIL || 'flowsurf.dev@gmail.com')
    } else {
        console.log('\n❌ Failed to send test email')
        console.log('Please check your Gmail credentials and app password')
    }
}

testEmail().catch(error => {
    console.error('\n❌ Error:', error.message)
    process.exit(1)
})
