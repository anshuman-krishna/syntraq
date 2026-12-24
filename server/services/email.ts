import { env } from '../utils/env'
import { log } from '../utils/log'

interface Mail {
  to: string
  subject: string
  lines: string[]
  link?: { label: string, url: string }
}

const escape = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

export function renderMail({ lines, link }: Mail): { text: string, html: string } {
  const paragraphs = lines.map(line => `<p>${escape(line)}</p>`).join('')
  const anchor = link ? `<p><a href="${escape(link.url)}">${escape(link.label)}</a></p>` : ''
  return {
    text: [...lines, ...(link ? [`${link.label}: ${link.url}`] : [])].join('\n\n'),
    html: `<div style="font:16px/1.5 sans-serif;color:#1c2422;max-width:480px">${paragraphs}${anchor}</div>`,
  }
}

export const emailConfigured = () => process.env.EMAIL_PROVIDER === 'resend'
  && Boolean(process.env.EMAIL_API_KEY && process.env.EMAIL_FROM)

export async function sendMail(mail: Mail): Promise<boolean> {
  const { text, html } = renderMail(mail)
  if (!emailConfigured()) {
    // links in these mails sign people in, so they only reach the log in development
    if (env.production) log.warn('email is not configured, nothing was sent', { subject: mail.subject })
    else log.info(`mail to ${mail.to}: ${mail.subject}\n${text}`)
    return false
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'authorization': `Bearer ${process.env.EMAIL_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: mail.to, subject: mail.subject, text, html }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) log.error('email rejected', { status: response.status, subject: mail.subject })
    return response.ok
  } catch (error) {
    log.error('email not sent', { reason: (error as Error).message, subject: mail.subject })
    return false
  }
}
