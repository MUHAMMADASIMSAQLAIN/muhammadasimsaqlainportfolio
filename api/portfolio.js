// api/portfolio.js
// Vercel Serverless Function — Live Supabase Database Backend

const { createClient } = require('@supabase/supabase-js');

// Support multiple standard environment variable naming conventions
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

function getSupabaseClient() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  try {
    return createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false }
    });
  } catch (err) {
    console.error('Failed to initialize Supabase client:', err);
    return null;
  }
}

module.exports = async (req, res) => {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-admin-password-hash');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const supabase = getSupabaseClient();

  // 1. GET: Fetch latest live portfolio data from Supabase
  if (req.method === 'GET') {
    if (!supabase) {
      return res.status(200).json({
        success: false,
        configured: false,
        message: 'Supabase credentials not configured in Vercel environment variables. Add SUPABASE_URL and SUPABASE_ANON_KEY.'
      });
    }

    try {
      const { data, error } = await supabase
        .from('portfolio_data')
        .select('*')
        .eq('id', 'main')
        .single();

      if (error && error.code !== 'PGRST116') {
        console.error('Supabase query error:', error);
        return res.status(500).json({ success: false, error: error.message });
      }

      if (!data || !data.data) {
        return res.status(200).json({
          success: false,
          configured: true,
          message: 'Connected to Supabase, but no portfolio record found. Click "Save & publish" in admin to seed it.'
        });
      }

      return res.status(200).json({
        success: true,
        configured: true,
        source: 'supabase',
        updated_at: data.updated_at,
        data: data.data
      });
    } catch (err) {
      console.error('API GET exception:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  // 2. POST: Save and publish updates directly to Supabase
  if (req.method === 'POST') {
    if (!supabase) {
      return res.status(400).json({
        success: false,
        configured: false,
        message: 'Supabase credentials not configured in Vercel environment variables.'
      });
    }

    try {
      let body = req.body;
      if (typeof body === 'string') {
        body = JSON.parse(body);
      }

      const portfolioData = body && body.data;
      if (!portfolioData) {
        return res.status(400).json({ success: false, error: 'Missing portfolio data in request body' });
      }

      // Security: Verify password hash if present
      const clientHash = req.headers['x-admin-password-hash'];
      const storedHash = portfolioData.admin && portfolioData.admin.hash;
      if (storedHash && clientHash !== storedHash) {
        return res.status(401).json({ success: false, error: 'Unauthorized: Invalid admin credentials' });
      }

      const { data, error } = await supabase
        .from('portfolio_data')
        .upsert({
          id: 'main',
          data: portfolioData,
          updated_at: new Date().toISOString()
        })
        .select();

      if (error) {
        console.error('Supabase upsert error:', error);
        return res.status(500).json({ success: false, error: error.message });
      }

      return res.status(200).json({
        success: true,
        configured: true,
        message: 'Portfolio data updated successfully in Supabase',
        updated_at: new Date().toISOString(),
        data: data && data[0]
      });
    } catch (err) {
      console.error('API POST exception:', err);
      return res.status(500).json({ success: false, error: err.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
};
