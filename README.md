<div align="center">
  <a href="https://muhammadasimsaqlainportfolio-pbae.vercel.app/">
    <img src="./assets/github-banner.png" alt="Muhammad Asim Saqlain — AI Full-Stack Developer & Agentic AI Engineer" width="100%" />
  </a>
</div>

# Muhammad Asim Saqlain — Full-Stack AI Portfolio

Live Portfolio: **[muhammadasimsaqlainportfolio-pbae.vercel.app](https://muhammadasimsaqlainportfolio-pbae.vercel.app/)**

Static two-page portfolio with cloud-backed Admin CMS:
- **Full-Stack AI & Data Science Engineering** (`/`)
- **AI Content & Creative Studio** (`/#studio`)
- **Admin Panel & CMS** (`/#admin`)

---

## Live Supabase Database & Backend Architecture

This portfolio features a real-time cloud backend powered by **Supabase PostgreSQL** and **Vercel Serverless Functions** (`/api/portfolio`).

### How It Works:
1. **Instant Page Loads**: The website boots in 0ms using embedded data, then asynchronously queries the Supabase database (`/api/portfolio`) for any live updates.
2. **Direct Cloud Updates**: When you make changes in the **Admin Panel** (`/#admin`) and click **Save & publish**, your updates are written directly to your Supabase PostgreSQL database.
3. **Instant Worldwide Display**: Any updates published to Supabase are immediately visible live to all visitors worldwide on mobile, tablet, and desktop without requiring GitHub commits or manual redeployments.

---

## 2-Minute Supabase Database Setup

### Step 1: Create Your Free Supabase Project
1. Go to [supabase.com](https://supabase.com) and log in or create a free account.
2. Click **New project** (e.g. name it `portfolio`).

### Step 2: Run the Database Schema
1. In your Supabase project dashboard, open the **SQL Editor** from the left navigation.
2. Open the file `supabase_schema.sql` from this repository, copy its contents, paste them into the SQL Editor, and click **Run**.
3. This creates the `portfolio_data` table, enables Row Level Security (RLS), and seeds it with your complete portfolio data (all 7 featured projects: Muntaha Home Kitchen, ClientFlow CRM, SmileCraft Dental Studio & CRM, Monaco Restaurant, ASIM SAQLAIN Shopify Store, ASIM SAQLAIN Fragrances, and Prism Video Downloader).

### Step 3: Connect to Your Portfolio
You can connect in either of two ways:

#### Option A: In Vercel Environment Variables (Recommended)
1. Go to your **Supabase Dashboard → Project Settings → API**.
2. Copy your **Project URL** and **anon public API key**.
3. In your **Vercel Dashboard → Your Portfolio Project → Settings → Environment Variables**, add:
   - `SUPABASE_URL` = `https://your-project.supabase.co`
   - `SUPABASE_ANON_KEY` = `your-anon-key`
4. Redeploy or trigger a new build on Vercel.

#### Option B: In the Portfolio Admin Panel
1. Open your portfolio at `/#admin` and sign in.
2. In the sidebar, click **Database (Supabase)**.
3. Enter your **Supabase Project URL** and **Anon Public API Key**.
4. Click **Push All Data to Supabase Now** and **Test Connection**.

---

## File Structure
- `index.html` – The single-page responsive application with client-side Supabase SDK & live sync
- `api/portfolio.js` – Vercel Serverless Function handling GET & POST with authentication and CORS
- `supabase_schema.sql` – PostgreSQL schema migration & seed script
- `portfolio-data.json` – Local JSON backup copy of all portfolio content
- `package.json` – Node.js dependencies (`@supabase/supabase-js`)
- `videos/` – AI UGC-style ad videos
- `Muhammad_Asim_Saqlain_CV.pdf` – Resume download
- `vercel.json` – Vercel deployment configuration
