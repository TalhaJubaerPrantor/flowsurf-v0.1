/**
 * Email Notification Utilities
 * 
 * Sends security alerts via Gmail using Nodemailer
 */

import nodemailer from 'nodemailer'

interface EmailOptions {
    to: string
    subject: string
    html: string
    text?: string
}

interface SecurityAlert {
    type: 'BRUTE_FORCE' | 'DDOS' | 'PASSWORD_ATTEMPT' | 'UNUSUAL_ACTIVITY'
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
    share_token: string
    ip_address?: string
    attempts?: number
    details: string
    timestamp: string
}

/**
 * Create Gmail transporter
 * Requires App Password if 2FA is enabled
 */
function createTransporter() {
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        throw new Error('Gmail credentials not configured')
    }

    return nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: process.env.GMAIL_USER,
            pass: process.env.GMAIL_APP_PASSWORD,
        },
    })
}

/**
 * Send generic email
 */
export async function sendEmail(options: EmailOptions): Promise<boolean> {
    try {
        const transporter = createTransporter()

        await transporter.sendMail({
            from: `"FlowSurf Security" <${process.env.GMAIL_USER}>`,
            to: options.to,
            subject: options.subject,
            text: options.text || options.html.replace(/<[^>]*>/g, ''), // Strip HTML for text version
            html: options.html,
        })

        console.log('✅ Email sent successfully to:', options.to)
        return true
    } catch (error) {
        console.error('❌ Failed to send email:', error)
        return false
    }
}

/**
 * Generate security alert email HTML
 */
function generateAlertHTML(alert: SecurityAlert): string {
    const severityColors = {
        LOW: '#3b82f6',
        MEDIUM: '#f59e0b',
        HIGH: '#ef4444',
        CRITICAL: '#dc2626'
    }

    const severityColor = severityColors[alert.severity]

    return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: ${severityColor}; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
        .content { background: #f9fafb; padding: 20px; border-radius: 0 0 8px 8px; }
        .detail { margin: 10px 0; padding: 10px; background: white; border-left: 4px solid ${severityColor}; }
        .detail-label { font-weight: bold; color: #666; }
        .footer { margin-top: 20px; padding-top: 20px; border-top: 1px solid #e5e7eb; color: #666; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h2 style="margin: 0;">🚨 Security Alert: ${alert.type.replace(/_/g, ' ')}</h2>
          <p style="margin: 5px 0 0 0;">Severity: ${alert.severity}</p>
        </div>
        <div class="content">
          <div class="detail">
            <span class="detail-label">Share Token:</span> <code>${alert.share_token}</code>
          </div>
          
          ${alert.ip_address ? `
            <div class="detail">
              <span class="detail-label">IP Address:</span> <code>${alert.ip_address}</code>
            </div>
          ` : ''}
          
          ${alert.attempts ? `
            <div class="detail">
              <span class="detail-label">Attempts:</span> ${alert.attempts}
            </div>
          ` : ''}
          
          <div class="detail">
            <span class="detail-label">Time:</span> ${new Date(alert.timestamp).toLocaleString()}
          </div>
          
          <div class="detail">
            <span class="detail-label">Details:</span><br>
            ${alert.details}
          </div>
          
          <div style="margin-top: 20px; padding: 15px; background: white; border-radius: 4px;">
            <strong>Recommended Actions:</strong>
            <ul style="margin: 10px 0;">
              ${alert.severity === 'CRITICAL' ? `
                <li>Review and potentially revoke the share link immediately</li>
                <li>Check access logs for this IP address</li>
                <li>Consider implementing IP blocking</li>
              ` : alert.severity === 'HIGH' ? `
                <li>Monitor this activity closely</li>
                <li>Review access logs for patterns</li>
                <li>Consider password protection for this share</li>
              ` : `
                <li>Monitor the situation</li>
                <li>Review if this is expected activity</li>
              `}
            </ul>
          </div>
        </div>
        <div class="footer">
          <p>This is an automated security alert from FlowSurf.</p>
          <p>To view full access logs, visit your admin dashboard.</p>
        </div>
      </div>
    </body>
    </html>
  `
}

/**
 * Send security alert email
 */
export async function sendSecurityAlert(alert: SecurityAlert): Promise<boolean> {
    const adminEmail = process.env.ADMIN_EMAIL || 'flowsurf.dev@gmail.com'

    const subject = `🚨 ${alert.severity} Security Alert: ${alert.type.replace(/_/g, ' ')}`
    const html = generateAlertHTML(alert)

    return sendEmail({
        to: adminEmail,
        subject,
        html
    })
}

/**
 * Send daily security summary
 */
export async function sendDailySummary(stats: {
    total_accesses: number
    successful: number
    failed: number
    unique_ips: number
    top_canvas: string | null
    threats_detected: number
}): Promise<boolean> {
    const adminEmail = process.env.ADMIN_EMAIL || 'flowsurf.dev@gmail.com'

    const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .stat { display: inline-block; margin: 10px; padding: 15px 20px; background: #f3f4f6; border-radius: 8px; text-align: center; }
        .stat-value { font-size: 32px; font-weight: bold; color: #3b82f6; }
        .stat-label { font-size: 12px; color: #666; text-transform: uppercase; }
      </style>
    </head>
    <body>
      <div class="container">
        <h2>📊 Daily Security Summary</h2>
        <p>Here's your shared canvas activity summary for the last 24 hours:</p>
        
        <div style="text-align: center; margin: 30px 0;">
          <div class="stat">
            <div class="stat-value">${stats.total_accesses}</div>
            <div class="stat-label">Total Accesses</div>
          </div>
          <div class="stat">
            <div class="stat-value">${stats.successful}</div>
            <div class="stat-label">Successful</div>
          </div>
          <div class="stat">
            <div class="stat-value">${stats.failed}</div>
            <div class="stat-label">Failed</div>
          </div>
          <div class="stat">
            <div class="stat-value">${stats.unique_ips}</div>
            <div class="stat-label">Unique IPs</div>
          </div>
          ${stats.threats_detected > 0 ? `
            <div class="stat" style="background: #fee2e2;">
              <div class="stat-value" style="color: #dc2626;">${stats.threats_detected}</div>
              <div class="stat-label">Threats Detected</div>
            </div>
          ` : ''}
        </div>
        
        ${stats.top_canvas ? `
          <p><strong>Most Accessed Canvas:</strong> ${stats.top_canvas}</p>
        ` : ''}
        
        <p style="color: #666; font-size: 14px; margin-top: 30px;">
          This is an automated daily summary from FlowSurf.<br>
          View detailed analytics in your admin dashboard.
        </p>
      </div>
    </body>
    </html>
  `

    return sendEmail({
        to: adminEmail,
        subject: '📊 Daily Security Summary - FlowSurf',
        html
    })
}
