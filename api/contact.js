// api/contact.js
// Vercel Serverless Function — Contact Form Handler (n8n Automation + Supabase Storage + Optional Resend Email)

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
    const n8nTarget = N8N_WEBHOOK_URL || (/^https?:\/\//.test(clientWebhook) ? clientWebhook : '');

    if (!name) return res.status(400).json({ success: false, error: 'Name is required.' });
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ success: false, error: 'Valid email is required.' });
    if (!subject) return res.status(400).json({ success: false, error: 'Subject is required.' });
    if (message.length < 10) return res.status(400).json({ success: false, error: 'Message must be at least 10 characters.' });

    let storedInDb = false;
    let emailedViaResend = false;
    let deliveredViaN8n = false;
    let n8nError = '';

    // 1. Trigger n8n Automation Workflow if configured
    if (n8nTarget) {
      try {
        const n8nRes = await fetch(n8nTarget, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            name,
            email,
            subject,
            message,
            recipient: CONTACT_TO_EMAIL,
            source: 'muhammadasimsaqlain-portfolio',
            submittedAt: new Date().toISOString()
          })
        });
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
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: 'Portfolio Contact <onboarding@resend.dev>',
          to: [CONTACT_TO_EMAIL],
          reply_to: email,
          subject: `[Portfolio] ${subject}`,
          text: `Name: ${name}\nEmail: ${email}\nSubject: ${subject}\n\nMessage:\n${message}`
        })
      });
      if (resendRes.ok) emailedViaResend = true;
    }

    const delivered = deliveredViaN8n || emailedViaResend;
    return res.status(200).json({
      success: true,
      delivered,
      deliveredViaN8n,
      storedInDb,
      emailedViaResend,
      n8nError: n8nError || undefined,
      message: delivered
        ? 'Your email has been delivered successfully.'
        : 'Message received.'
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message || 'Server error' });
  }
};
