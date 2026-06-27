# StepUp - Deployment & Setup Guide

This document provides step-by-step instructions to set up, configure, and deploy the **StepUp** platform. 

StepUp is built as a React Single Page Application (SPA) using **Vite**, styled with **Tailwind CSS**, and backed by **Supabase** for database, authentication, and AI-enabled Edge Functions.

---

## Prerequisites

Before starting, ensure you have:
1. A **Supabase** account (Free tier is sufficient).
2. An **OpenAI API Key** (for smart IEP and progress report generation).
3. A **Vercel** account OR a **Replit** account.
4. (Optional) A custom SMTP provider account (e.g., **Resend**, **SendGrid**, or **AWS SES**) to avoid default email limits.

---

## Step 1: Supabase Backend Setup

### 1. Database Schema
1. Create a new project in the [Supabase Dashboard](https://supabase.com).
2. Navigate to the **SQL Editor** in the left sidebar.
3. Open the file `src/utils/sql-templates.ts` in your local project workspace. Copy the entire SQL script contained within the `SQL_SETUP_SCRIPT` constant.
4. Paste the SQL script into the Supabase SQL editor and click **Run**.
   - This script creates all required tables: `profiles`, `children`, `child_collaborators`, `sessions`, `calendar_events`, `child_files`, `yearly_goals`, `system_settings`, `goal_bank`, `ai_reports`, and `ai_insights`.
   - It also enables **Row Level Security (RLS)** and sets up secure access control policies.

### 2. Storage Buckets
The application stores documents and file uploads for child records.
1. In the Supabase Dashboard, go to **Storage** -> **Buckets**.
2. Click **New Bucket**.
3. Name it **`child-documents`**.
4. Set the bucket privacy to **Private** (do not toggle Public).
5. Click **Create Bucket**.
6. Set up the RLS policies by running the following SQL in the SQL Editor:
   ```sql
   -- Enable Row Level Security (RLS) on storage
   ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

   -- Policy: Allow therapists to upload files to folders matching their child's ID
   CREATE POLICY "Allow authenticated users to upload documents"
   ON storage.objects FOR INSERT TO authenticated
   WITH CHECK (
     bucket_id = 'child-documents' AND
     EXISTS (
       SELECT 1 FROM public.children
       WHERE children.id::text = split_part(name, '/', 1)
       AND (
         children.therapist_id = auth.uid() 
         OR EXISTS (
           SELECT 1 FROM public.child_collaborators 
           WHERE child_id = children.id AND collaborator_id = auth.uid()
         )
       )
     )
   );

   -- Policy: Allow therapists to read documents matching their child's ID
   CREATE POLICY "Allow authenticated users to read documents"
   ON storage.objects FOR SELECT TO authenticated
   USING (
     bucket_id = 'child-documents' AND
     EXISTS (
       SELECT 1 FROM public.children
       WHERE children.id::text = split_part(name, '/', 1)
       AND (
         children.therapist_id = auth.uid() 
         OR EXISTS (
           SELECT 1 FROM public.child_collaborators 
           WHERE child_id = children.id AND collaborator_id = auth.uid()
         )
       )
     )
   );
   ```

### 3. Deploy Supabase Edge Functions (AI Engines)
The AI features rely on the `generate-smart-content` edge function.
1. Install the Supabase CLI locally if you haven't:
   ```bash
   npm install -g supabase
   ```
2. Log in and link your local repository to your Supabase project:
   ```bash
   supabase login
   # You will need your Supabase project reference (e.g. mdyoupycutjoxxcvyvnd)
   supabase link --project-ref <your-project-ref>
   ```
3. Deploy the Edge Function:
   ```bash
   supabase functions deploy generate-smart-content
   ```
4. Set the OpenAI API Key as a secret in your Supabase project:
   ```bash
   supabase secrets set OPENAI_API_KEY="your-openai-api-key-here"
   ```

### 4. Custom SMTP Provider (Email limits)
By default, Supabase restricts authentication emails to 3 per hour. To deploy a public release:
1. Go to **Project Settings** -> **Auth** -> **Email Templates**.
2. Translate templates into Hebrew and customize them with your branding.
3. Under **Auth Settings**, toggle **Enable Custom SMTP** and enter your credentials (e.g. from Resend or SendGrid).

---

## Step 2: Local Environment Setup

Create a file named `.env` in the root of the project (use `.env.example` as a starting point) and supply your Supabase project credentials:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key-here
```

---

## Step 3: Deployment Options

### Option A: Deployment to Vercel (Recommended)

Vercel is the ideal host for static SPAs like StepUp.

#### Method 1: Git Integration (Dashboard)
1. Push your local workspace code to a private or public GitHub/GitLab repository.
2. Log in to the [Vercel Dashboard](https://vercel.com).
3. Click **Add New** -> **Project**.
4. Import your StepUp Git repository.
5. In the configuration steps:
   - Vercel will automatically detect **Vite** as the framework.
   - Expand the **Environment Variables** section.
   - Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
6. Click **Deploy**. Vercel will build and serve the application with automatic SSL and client-side rewrites (via `vercel.json`).

#### Method 2: Vercel CLI
1. Install Vercel CLI: `npm install -g vercel`
2. Run `vercel` in the project root directory.
3. Set environment variables when prompted or configure them in the Vercel project settings dashboard.
4. Deploy to production: `vercel --prod`

---

### Option B: Deployment to Replit

Replit is suitable for rapid sharing and sandbox workspaces. The project is pre-configured with automatic Replit configuration files (`.replit` and `replit.nix`).

1. Create a new Repl on [Replit](https://replit.com).
2. Select **Import from GitHub** and paste your repository link.
3. Once imported, navigate to **Tools** -> **Secrets** (the key icon).
4. Add your secrets:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Click **Run**. Replit will automatically load the environment deps via Nix, install missing dependencies using `pnpm`, and start the Vite server bound to all interfaces on port `8080`.

---

## Step 4: Mobile Builds (Capacitor Scaffold)

StepUp is pre-configured with **Capacitor** for mobile packaging.
To build native Android or iOS apps:
1. Install native tooling:
   ```bash
   # Add Android Studio and/or Xcode to your machine
   npx cap add android
   npx cap add ios
   ```
2. Build the web app assets:
   ```bash
   npm run build
   ```
3. Sync the compiled assets to the mobile platforms:
   ```bash
   npx cap sync
   ```
4. Open the IDE to run/build the package:
   ```bash
   npx cap open android # Opens Android Studio
   npx cap open ios     # Opens Xcode
   ```
5. Modify `capacitor.config.ts` if you want local live-reload testing on an emulator:
   ```typescript
   server: {
     url: 'http://10.0.2.2:8080', // Android emulator loopback to localhost
     cleartext: true
   }
   ```
