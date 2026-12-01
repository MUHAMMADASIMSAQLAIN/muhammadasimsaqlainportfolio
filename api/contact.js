// api/contact.js
// Vercel Serverless Function — Contact Form Handler (n8n Automation + Supabase + Resend + FormSubmit Relay)

let createClient = null;
try { ({ createClient } = require('@supabase/supabase-js')); } catch (_) {}

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const N8N_WEBHOOK_URL = process.env.N8N_WEBHOOK_URL || '';
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const CONTACT_TO_EMAIL = process.env.CONTACT_TO_EMAIL || 'asimsaqlain85@gmail.com';

function getSupabaseClient() {
  if (!createClient || !SUPABASE_URL || !SUPABASE_KEY) return null;
  try {
    return createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false }
    });
  } catch (err) {
    return null;
  }
}

async function fetchWithTimeout(url, options, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return res.status(200).json({
      success: true,
      service: 'Portfolio Contact API',
      recipient: CONTACT_TO_EMAIL,
      n8nConfigured: Boolean(N8N_WEBHOOK_URL),
      supabaseConfigured: Boolean(SUPABASE_URL && SUPABASE_KEY),
      resendConfigured: Boolean(RESEND_API_KEY)
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    let body = req.body;
    if (typeof body === 'string') {
      body = JSON.parse(body || '{}');
    }

    const name = String((body && body.name) || '').trim();
    const email = String((body && body.email) || '').trim();
    const subject = String((body && body.subject) || '').trim();
    const message = String((body && body.message) || '').trim();
    const clientWebhook = String((body && body.n8nWebhook) || '').trim();
    const recipient = String((body && body.recipient) || CONTACT_TO_EMAIL).trim();
    const n8nTarget = N8N_WEBHOOK_URL || (/^https?:\/\//.test(clientWebhook) ? clientWebhook : '');

    if (!name) return res.status(400).json({ success: false, error: 'Name is required.' });
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ success: false, error: 'Valid email is required.' });
    if (!subject) return res.status(400).json({ success: false, error: 'Subject is required.' });
    if (message.length < 10) return res.status(400).json({ success: false, error: 'Message must be at least 10 characters.' });

    let storedInDb = false;
    let emailedViaResend = false;
    let deliveredViaN8n = false;
    let deliveredViaFormSubmit = false;
    let needsActivation = false;
    let n8nError = '';
    let formSubmitError = '';

    // 1. Trigger n8n Automation Workflow if configured
    if (n8nTarget) {
      try {
        const n8nRes = await fetchWithTimeout(n8nTarget, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            name,
            email,
            subject,
            message,
            recipient,
            source: 'muhammadasimsaqlain-portfolio',
            submittedAt: new Date().toISOString()
          })
        }, 12000);
        const n8nJson = await n8nRes.json().catch(() => ({}));
        if (n8nRes.ok && n8nJson.success !== false) {
          deliveredViaN8n = true;
        } else {
          n8nError = n8nJson.message || `n8n HTTP ${n8nRes.status}`;
        }
      } catch (err) {
        n8nError = err.message || 'Failed to reach n8n webhook';
      }
    }

    // 2. Store in Supabase contact_messages table if configured
    const supabase = getSupabaseClient();
    if (supabase) {
      const { error } = await supabase.from('contact_messages').insert({
        name,
        email,
        subject,
        message,
        created_at: new Date().toISOString()
      });
      if (!error) storedInDb = true;
    }

    // 3. Send directly via Resend API if RESEND_API_KEY is configured
    if (RESEND_API_KEY) {
      try {
        const resendRes = await fetchWithTimeout('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: 'Portfolio Contact <onboarding@resend.dev>',
            to: [recipient],
            reply_to: email,
            subject: `[Portfolio] ${subject}`,
            text: `Name: ${name}\nEmail: ${email}\nSubject: ${subject}\n\nMessage:\n${message}`
          })
        }, 10000);
        if (resendRes.ok) emailedViaResend = true;
      } catch (_) {}
    }

    // 4. Server-side FormSubmit relay if n8n and Resend did not already deliver
    if (!deliveredViaN8n && !emailedViaResend) {
      const clientEndpoint = String((body && body.formEndpoint) || '').trim();
      const fsEndpoint = /^https:\/\/formsubmit\.co\/ajax\//.test(clientEndpoint)
        ? clientEndpoint
        : `https://formsubmit.co/ajax/${encodeURIComponent(recipient)}`;
      try {
        const fsRes = await fetchWithTimeout(fsEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'Origin': 'https://muhammadasimsaqlain-portfolio.vercel.app',
            'Referer': 'https://muhammadasimsaqlain-portfolio.vercel.app/',
            'User-Agent': 'Mozilla/5.0 (compatible; PortfolioContactRelay/1.0)'
          },
          body: JSON.stringify({
            name,
            email,
            subject,
            message,
            _replyto: email,
            _subject: `Portfolio Inquiry: ${subject}`,
            _template: 'table'
          })
        }, 12000);
        const fsJson = await fsRes.json().catch(() => ({}));
        const fsMsg = String(fsJson.message || '');
        if (fsRes.ok) {
          if (fsJson.success === false || fsJson.success === 'false') {
            if (/activat/i.test(fsMsg)) {
              needsActivation = true;
            } else {
              formSubmitError = fsMsg || 'FormSubmit rejected submission';
            }
          } else {
            deliveredViaFormSubmit = true;
          }
        } else {
          formSubmitError = fsMsg || `FormSubmit HTTP ${fsRes.status}`;
        }
      } catch (err) {
        formSubmitError = err.message || 'FormSubmit connection error';
      }
    }

    const delivered = deliveredViaN8n || emailedViaResend || deliveredViaFormSubmit;
    return res.status(200).json({
      success: delivered || needsActivation || storedInDb,
      delivered,
      needsActivation,
      deliveredViaN8n,
      deliveredViaFormSubmit,
      storedInDb,
      emailedViaResend,
      n8nError: n8nError || undefined,
      formSubmitError: formSubmitError || undefined,
      message: delivered
        ? 'Your email has been delivered successfully.'
        : needsActivation
          ? `Activation email sent to ${recipient}. Open that inbox once and click "Activate Form" to complete setup.`
          : (formSubmitError || n8nError || 'Could not deliver message.')
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || 'Server error' });
  }
};
