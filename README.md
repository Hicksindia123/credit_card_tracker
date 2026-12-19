# Hicks India — Credit Card Payment Tracker Portal

A responsive, team-only web portal for logging credit card payments, uploading invoices to Google Drive, tracking pending invoices, and visualizing INR spend analytics.

- **Frontend:** React + Vite + TypeScript + Tailwind CSS + Recharts (hosted free on **GitHub Pages**)
- **Authentication:** Google Identity Services (GIS) ID Token (JWT)
- **Backend API:** Google Apps Script Web App (`doGet` / `doPost`)
- **Database:** Google Sheets (`Payments`, `CreditCards`, `Allowlist`)
- **Invoice Storage:** Private Google Drive folder

---

## Security Architecture

- **Mandatory Google Sign-In:** Only `easg@hicksindia.com`, `yatharth@hicksindia.com`, and `sg@hicksindia.com` are permitted.
- **Two-Layer Gate (Never Trust the Client):**
  1. The frontend immediately blocks any non-allowlisted email before loading app views.
  2. **Every single API call** sends the Google ID token (JWT) to Apps Script, where `verifyIdToken()` cryptographically verifies the token via Google's `tokeninfo` endpoint, checks `aud`, `iss`, `exp`, and `email_verified`, and re-reads the `Allowlist` sheet tab before executing any read/write action. Unauthorized requests are rejected with status `403`.
- **Private Sheet & Drive Folder:** Never share the Google Sheet or Drive folder with *"Anyone with the link"*. Only share them explicitly with the 3 team emails.

---

## Quick Checklist of `<<REPLACE_ME>>` Values

You will collect **4 values** as you follow the steps below:

| Placeholder | Where you get it | Where you paste it |
| --- | --- | --- |
| `<<REPLACE_ME>>` (Drive Folder ID) | Step 1.3 — Google Drive folder URL | `apps-script/Code.gs` → `INVOICE_FOLDER_ID` |
| `<<REPLACE_ME>>` (Google Client ID) | Step 2.4 — Google Cloud Console OAuth Client | `apps-script/Code.gs` → `GOOGLE_CLIENT_ID`, `.env` (local), & GitHub Repo Variable `VITE_GOOGLE_CLIENT_ID` |
| `<<REPLACE_ME>>` (Apps Script Web App URL) | Step 3.4 — Apps Script Deploy → Web App URL | `.env` (local) & GitHub Repo Variable `VITE_APPS_SCRIPT_URL` |
| `<<REPLACE_ME_GITHUB_USERNAME>>` / `<<REPLACE_ME_REPO_NAME>>` | Step 4 — Your GitHub account & repo name | Step 2.4 (GCP Authorized Origins) & live URL |

---

## Step 1: Set Up Google Drive Folder & Google Sheet

### 1.1 Create the Google Sheet
1. Go to [Google Sheets](https://sheets.google.com) signed in as your admin/team owner Google account.
2. Click **Blank spreadsheet** and rename it to **`Hicks India - Credit Card Payments`**.
3. **Keep the Sheet private** (do NOT turn on "Anyone with the link"). Optionally share it only with `easg@hicksindia.com`, `yatharth@hicksindia.com`, and `sg@hicksindia.com`.

### 1.2 Create the 3 Tabs & Seed Data
Rename the default tab and add two more tabs so you have **exact** case-sensitive names:

1. Tab 1: **`Payments`**
   - Row 1 headers (columns `A` through `K`):
     ```
     id | timestamp | date | amount | credit_card | purpose | status | invoice_url | otp | created_by | requested_by
     ```
   - Optional sample rows: import [`seed-data/Payments.csv`](seed-data/Payments.csv) via **File → Import → Upload → Replace current sheet** (or delete sample rows before going live).
   - **Existing sheets migration:** `addPayment()` automatically calls `ensureRequestedByColumn()` to append the `requested_by` header in column `K` without shifting existing columns `A`–`J`. You can also run `ensureRequestedByColumn` manually once from the Apps Script editor.

2. Tab 2: **`CreditCards`**
   - Row 1 headers (`A` through `D`):
     ```
     card_name | last4 | issuer | active
     ```
   - Import [`seed-data/CreditCards.csv`](seed-data/CreditCards.csv) or enter your real company cards. Only rows with `active` = `TRUE` appear in the Entry form dropdown.

3. Tab 3: **`Allowlist`**
   - Row 1 header (`A1`):
     ```
     email
     ```
   - Import [`seed-data/Allowlist.csv`](seed-data/Allowlist.csv) or enter these 3 rows (`A2:A4`):
     - `easg@hicksindia.com`
     - `yatharth@hicksindia.com`
     - `sg@hicksindia.com`

### 1.3 Create the Private Google Drive Folder for Invoices
1. Go to [Google Drive](https://drive.google.com).
2. Click **+ New → New folder**, name it **`CC Payment Invoices`**.
3. Right-click the folder → **Share → Share**:
   - Add `easg@hicksindia.com`, `yatharth@hicksindia.com`, and `sg@hicksindia.com` as **Viewer** (or **Editor**).
   - Confirm **General access** stays **Restricted** (NEVER "Anyone with the link").
4. Open the folder and look at your browser address bar:
   ```
   https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz
                                          └──────────┬─────────────┘
                                             Copy this Folder ID
   ```
   Save this as your **Drive Folder ID** (`<<REPLACE_ME>>`).

---

## Step 2: Set Up Google Cloud Platform (GCP) OAuth Client

### 2.1 Create or Select a GCP Project
1. Go to [Google Cloud Console](https://console.cloud.google.com/).
2. At the top bar, click the project dropdown → **New Project**.
3. Name it **`hicks-cc-tracker`**, select your organization (`hicksindia.com` if shown), and click **Create**.
4. Make sure the new project is selected in the top dropdown.

### 2.2 Configure the OAuth Consent Screen
1. In the left menu, go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Overview** in the newer UI).
2. Choose User Type:
   - **If `hicksindia.com` is a Google Workspace domain (default):** choose **Internal** and click **Create**.
   - **If `hicksindia.com` is NOT Google Workspace:** choose **External**, click **Create**, keep publishing status in **Testing**, and under **Test users**, add all 3 emails:
     - `easg@hicksindia.com`
     - `yatharth@hicksindia.com`
     - `sg@hicksindia.com`
3. Fill in:
   - **App name:** `Hicks India CardPay Tracker`
   - **User support email:** `sg@hicksindia.com` (or your admin email)
   - **Developer contact information:** `sg@hicksindia.com`
4. Click **Save and Continue**.

### 2.3 Scopes
- On the **Scopes** step, you do **not** need any sensitive or restricted scopes — Google Sign-In only needs basic identity claims (`openid`, `email`, `profile`), which GIS includes automatically. Click **Save and Continue** through to the summary.

### 2.4 Create OAuth 2.0 Client ID (Web Application)
1. Go to **APIs & Services → Credentials** (or **Google Auth Platform → Clients**).
2. Click **+ Create Credentials → OAuth client ID**.
3. Set **Application type** to **Web application**.
4. Name it **`Hicks CC Tracker Web`**.
5. Under **Authorized JavaScript origins**, click **+ Add URI** and add:
   - `https://<<REPLACE_ME_GITHUB_USERNAME>>.github.io` *(no trailing slash, no repo path)*
   - `http://localhost:5173` *(for local Vite dev)*
   - `http://localhost:4173` *(optional, for `npm run preview`)*
6. Under **Authorized redirect URIs**, click **+ Add URI** and add:
   - `https://<<REPLACE_ME_GITHUB_USERNAME>>.github.io/<<REPLACE_ME_REPO_NAME>>`
   - `https://<<REPLACE_ME_GITHUB_USERNAME>>.github.io/<<REPLACE_ME_REPO_NAME>>/`
   - `http://localhost:5173`
7. Click **Create**.
8. A popup will display **Your Client ID** (looks like `123456789012-abc...apps.googleusercontent.com`).
   Copy this — it is your `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` (`<<REPLACE_ME>>`).

---

## Step 3: Deploy the Google Apps Script Backend

### 3.1 Bind Apps Script to Your Google Sheet
1. Open your **`Hicks India - Credit Card Payments`** Google Sheet from Step 1.
2. In the top menu, click **Extensions → Apps Script**.
3. In the Apps Script editor, rename the project (top-left) to **`CC Payment Tracker API`**.

### 3.2 Paste `Code.gs`, `DailyReport.gs`, and `appsscript.json`
1. In the left sidebar, open `Code.gs`, delete its placeholder `myFunction`, and paste the full contents of [`apps-script/Code.gs`](apps-script/Code.gs).
2. Add a new script file named `DailyReport.gs` and paste the contents of [`apps-script/DailyReport.gs`](apps-script/DailyReport.gs).
3. Replace the two `<<REPLACE_ME>>` values near the top of `Code.gs`:
   - `GOOGLE_CLIENT_ID`: paste your Client ID from Step 2.4.
   - `INVOICE_FOLDER_ID`: paste your Drive Folder ID from Step 1.3.
4. *(Recommended)* Enable manifest editing: click the **Project Settings** gear icon (left sidebar) → check **Show "appsscript.json" manifest file in editor**.
5. Return to **Editor** (`</>`), click `appsscript.json`, and replace its contents with [`apps-script/appsscript.json`](apps-script/appsscript.json).
6. Click the **Save** icon (or `Ctrl+S`).

### 3.2b Configure Scheduled Daily PDF Email Report
The backend includes an automated end-of-day trigger (`apps-script/DailyReport.gs`) that generates a **single-page A4 PDF** (daily payment details + MTD summary with `requested_by` and card breakdowns) and emails it via `GmailApp.sendEmail()`.

> **Note on SMTP credentials:** Google Apps Script runs inside Google's managed V8 sandbox and does not support raw TCP/SMTP sockets. Mail is sent via Google Workspace OAuth (`gmail.send` scope). To send as `mis@hicksindia.com`, either deploy the script from that account or add/verify `mis@hicksindia.com` under **Gmail → Settings → Accounts → Send mail as**.

1. In the Apps Script editor, go to **Project Settings → Script Properties** and add:
   - `REPORT_FROM` = `mis@hicksindia.com`
   - `REPORT_RECIPIENTS` = `yatharth@hicksindia.com,sg@hicksindia.com`
   - `REPORT_SCHEDULE_HOUR` = `19` *(24-hour clock in `REPORT_TIMEZONE`, e.g. `19` for 7:00 PM IST)*
   - `REPORT_SCHEDULE_MINUTE` = `0` *(Apps Script triggers run within ±15 minutes of this minute)*
   - `REPORT_TIMEZONE` = `Asia/Kolkata`
   - `REPORT_ENABLED` = `true`
2. In the editor toolbar dropdown, select **`setupDailyReportTrigger`** and click **Run** (approve the additional Gmail & trigger permissions when prompted).
3. To test immediately without waiting for the schedule, run **`sendDailyPaymentReport`**. To pause the schedule later, run **`removeDailyReportTrigger`** or set `REPORT_ENABLED` to `false`.

### 3.3 Authorize & Test Permissions Once
1. In the Apps Script toolbar dropdown (next to Debug), select `listCreditCards` and click **Run**.
2. Google will ask you to **Review permissions**:
   - Choose your Google account.
   - If you see *"Google hasn't verified this app"*, click **Advanced → Go to CC Payment Tracker API (unsafe) → Allow** (this only appears because it's your own internal script).
3. Verify the Execution Log completes without errors.

### 3.4 Deploy as a Web App
1. Top-right of Apps Script editor → click **Deploy → New deployment**.
2. Click the gear icon next to **Select type** → choose **Web app**.
3. Set:
   - **Description:** `v1 initial release`
   - **Execute as:** **`Me (<your-email>)`**
   - **Who has access:** **`Anyone`**
     *(Why "Anyone"? It lets your GitHub Pages browser app reach the URL without hitting a Google login redirect screen; security is enforced inside `Code.gs` by `verifyIdToken()` checking the signed Google JWT and the `Allowlist` sheet tab on every request.)*
4. Click **Deploy**.
5. Copy the **Web app URL** (looks like `https://script.google.com/macros/s/AKfycb.../exec`).
   This is your `VITE_APPS_SCRIPT_URL` (`<<REPLACE_ME>>`).

> **Important Note on Updates:** Whenever you edit `Code.gs` in the future, click **Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy** so the live `/exec` URL runs your updated code.

### 3.5 Why CORS Works Without Errors
Google Apps Script Web Apps do not support custom response headers or `OPTIONS` CORS preflight requests. To avoid triggering a preflight, the frontend sends all `POST` requests with `Content-Type: text/plain;charset=utf-8` (a CORS-safelisted simple request) containing the JSON payload and `idToken`.

---

## Step 4: Deploy Frontend to GitHub Pages

### 4.1 Push Code to GitHub
1. Create a new repository on [GitHub](https://github.com/new) (e.g., `credit_card_payments`).
2. Push this project to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Initial credit card payment tracker portal"
   git branch -M main
   git remote add origin https://github.com/<<REPLACE_ME_GITHUB_USERNAME>>/<<REPLACE_ME_REPO_NAME>>.git
   git push -u origin main
   ```

### 4.2 Configure GitHub Pages & Environment Variables
> **Note on Vite env vars:** `VITE_GOOGLE_CLIENT_ID` and `VITE_APPS_SCRIPT_URL` are embedded into the public frontend JavaScript bundle (which is normal for OAuth Client IDs and API endpoints). Real security lives in the backend `verifyIdToken()` and `Allowlist` check.

1. In your GitHub repository, go to **Settings → Pages**:
   - Under **Build and deployment → Source**, select **GitHub Actions**.
2. Go to **Settings → Secrets and variables → Actions → Variables** tab:
   - Click **New repository variable** and add:
     - Name: `VITE_GOOGLE_CLIENT_ID` | Value: `<<REPLACE_ME>>` *(from Step 2.4)*
   - Click **New repository variable** again and add:
     - Name: `VITE_APPS_SCRIPT_URL` | Value: `<<REPLACE_ME>>` *(from Step 3.4)*
3. Go to the **Actions** tab → click **Deploy to GitHub Pages** → **Run workflow** (or push any commit to `main`).
4. Wait ~1 minute for the workflow to turn green. Your live portal URL will be:
   ```
   https://<<REPLACE_ME_GITHUB_USERNAME>>.github.io/<<REPLACE_ME_REPO_NAME>>/
   ```
   *(The workflow automatically sets `VITE_BASE_PATH=/<<REPLACE_ME_REPO_NAME>>/` for Vite.)*

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Create local .env from template and fill in your two <<REPLACE_ME>> values
cp .env.example .env

# 3. Start local dev server (http://localhost:5173)
npm run dev
```

---

## Troubleshooting

- **`Error 400: origin_mismatch` on Google Sign-In:**
  Make sure `https://<<REPLACE_ME_GITHUB_USERNAME>>.github.io` (exact scheme, no trailing slash, no repo path) is listed under **Authorized JavaScript origins** in GCP Credentials. Changes in GCP can take 2–5 minutes to propagate.
- **`Access Denied (403)` even for an allowed team email:**
  Check the `Allowlist` tab in your Google Sheet — ensure there are no trailing spaces and the header cell `A1` is exactly `email`.
- **Invoice link opens a "You need access" Google Drive page for a teammate:**
  Open your `CC Payment Invoices` folder in Google Drive and confirm it is shared with all 3 team emails.
- **Backend returns `Unexpected non-JSON response`:**
  Confirm your Apps Script deployment has **Who has access: Anyone** and that `VITE_APPS_SCRIPT_URL` ends with `/exec` (not `/dev`).
