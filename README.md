# Financial Forms Management System (Supabase + Vercel edition)

Editable HTML versions of the nine accounting forms: Purchase Order, Purchase Request, Supplies Ledger
Card, Stock Card, Liquidation Report, General Ledger, Journal Entry Voucher, Disbursement Voucher and
Subsidiary Ledger. Built with HTML, CSS, vanilla JavaScript, Node.js and Express.

This edition stores its data in **Supabase** and is published on **Vercel**. It connects to Supabase with your
**Project URL + secret key** (no database password or connection string). The feature set is the same as the
original XAMPP/MySQL version, plus a real sign-in page (accounts live in your Supabase database) so the public site is not open to everyone.

---

## Deploy online (about 15 minutes)

### 1. Create the database in Supabase
1. Sign in at <https://supabase.com> and click **New project**. Choose a name and a region near you, and set
   a database password (you will not need it again for this app, but keep it somewhere safe).
2. When the project is ready, open **SQL Editor → New query**.
3. Open `database/supabase_schema.sql` from this folder, copy everything into the editor, and click **Run**.
   You should see "Success". Under **Table Editor** you will now see `documents`, `subsidiary_ledger`,
   `disbursement_voucher` and `activity_logs`.
   (The script is safe to run again; it never deletes data.)

### 2. Copy your Supabase URL and secret key
1. **Project URL:** looks like `https://abcdefghijklmnop.supabase.co` (your project reference + `.supabase.co`).
   It is shown in **Project Settings → Data API** (and in the project's Connect window).
2. **Secret key:** open **Project Settings → API Keys**. Copy the **Secret key** (starts with `sb_secret_`; click the
   eye icon to reveal it). If your project shows the older key style, use the **service_role** key from the
   "Legacy API keys" tab.

> **Use the secret key, not the publishable / anon key.** The schema deliberately blocks the publishable key
> from reading anything, so the app would show "Offline" with it. The secret key can read and write
> everything: keep it only in Vercel's environment variables. **Never** paste it into the web page code, send
> it in chat, or commit it to GitHub. If it leaks, create a new one in the same API Keys page.

### 3. Put the project on GitHub
Create a new (private) GitHub repository and upload this folder's contents to it. The `.gitignore` already keeps
`node_modules` and `.env` out. Do **not** commit a `.env` file.

### 4. Deploy on Vercel
1. Sign in at <https://vercel.com> and click **Add New → Project**, then import your GitHub repository.
2. Leave **Framework Preset** as **Other**. Leave the build and output settings empty.
3. Open **Environment Variables** and add:

   | Name | Value |
   |------|-------|
   | `SUPABASE_URL` | your Project URL from step 2 |
   | `SUPABASE_SECRET_KEY` | your secret key from step 2 |
   | `SUPABASE_PUBLISHABLE_KEY` | your publishable key from step 2 (optional; only needed for Google sign-in) |
   | `SESSION_SECRET` | a long random string (32+ characters). Make one by running `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `APP_TIMEZONE` | `Asia/Manila` (optional; used for documents that have no date) |

4. Click **Deploy**. When it finishes, open the Vercel URL. You will see the sign-in page. Before anyone can
   sign in, create the first account (next step).

### 5. Create sign-in accounts
Accounts are stored in the `app_users` table (passwords are saved only as salted hashes). Create them from your own
computer, using the same `.env` as in "Run it on your own computer" below (it points at the same Supabase project):

```
npm run create-user -- admin "Your Full Name"     # asks for a password (typing is hidden)
npm run users -- list                             # see everyone
npm run users -- password admin                   # set a new password (also unlocks the account)
npm run users -- disable alice                    # stop someone signing in (takes effect immediately)
npm run users -- enable alice
```

There is also a public **Create account** link on the sign-in page, so people can register themselves
(set `ALLOW_REGISTRATION=false` to close sign-ups and rely only on the commands above). After signing in the
dashboard should show **Database: Connected**.

### 6. Add Google sign-in (optional)

The login page can show a **Continue with Google** button. Supabase Auth runs the Google
handshake; this app then checks the Google identity and issues its normal sign-in cookie, so the
rest of the app is unchanged. You need two things: a Google OAuth client and Supabase Auth enabled.

> Usernames for Google accounts come from the part of the email before `@`. If that name is already
> taken, a number is added (`maria`, `maria-1`, …). Google users cannot sign in with a password; an
> administrator can still disable them with `npm run users -- disable <username>`.

**A. Google Cloud (create the OAuth client)**
1. Open <https://console.cloud.google.com> and pick (or create) a project.
2. Go to **APIs & Services → OAuth consent screen**. Choose **External**, fill in the app name and
   support email, and save. While testing, add your own Google account under **Test users**.
3. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**.
4. Application type: **Web application**. Name it (for example `FinCore`).
5. Under **Authorized redirect URIs**, add the callback URL Supabase shows you in the next part.
   It looks like `https://<your-project-ref>.supabase.co/auth/v1/callback`.
   Click **Create** and copy the **Client ID** and **Client secret**.

**B. Supabase (turn the provider on)**
1. Open your project at <https://supabase.com/dashboard>.
2. Go to **Authentication → Providers** (older dashboards: **Authentication → Sign In / Providers**).
3. Find **Google**, switch it **on**, paste the **Client ID** and **Client secret** from Google, and
   click **Save**.
4. Go to **Authentication → URL Configuration**.
   - **Site URL:** `http://localhost:3000` for local work, or your Vercel URL when deployed.
   - **Redirect URLs:** add both the local and hosted callback pages used by this app:
     ```
     http://localhost:3000/auth/callback
     https://your-app.vercel.app/auth/callback
     ```
     (Use your real Vercel domain. You can add both at once while you develop.)
5. Go to **Project Settings → API Keys** and copy the **Publishable key** (starts with
   `sb_publishable_`; older projects: the **anon** key from **Legacy API keys**).

**C. This app**
1. Put the publishable key in your environment (never the secret key in the browser):
   - Local: add `SUPABASE_PUBLISHABLE_KEY=sb_publishable_...` to `.env`.
   - Vercel: add the same variable under **Settings → Environment Variables**, then **Redeploy**.
2. Run the latest `database/supabase_schema.sql` once (it adds the email/auth columns and the
   `ffs_oauth_user` function the Google flow needs; it is safe to re-run).
3. Restart the server (`npm start`) or redeploy. The button appears on `/login` as soon as
   `/api/auth/config` reports Supabase Auth is configured.

**D. Test it**
1. Open <http://localhost:3000/login> and click **Continue with Google**.
2. Pick a Google account. You should land back on `/auth/callback`, then be taken into the app.
3. Check **Authentication → Users** in Supabase to see the new Google user, and
   `npm run users -- list` to see the matching app account.

If you later change the domain, update **Site URL** and **Redirect URLs** in Supabase, and add the
new callback to the Google client's **Authorized redirect URIs** (Google only redirects to the
Supabase callback URL, so you normally do not add your Vercel URL there).

### 7. Add demo data (optional)
To create a `demo` account plus sample Disbursement Vouchers, Journal Entry Vouchers and Subsidiary
Ledgers (including the 18 checks from the June 2026 Report of Checks Issued, total ₱1,682,700.00):

```
npm run seed-demo
```

It is safe to run more than once (existing document numbers are skipped). The demo sign-in is
**username `demo` / password `Demo1234`** — change or disable it before going live.

**No Node.js?** Run the same seed from **Supabase → SQL Editor** instead:
open `database/seed_demo.sql`, paste it into a new query, and click **Run**. It creates three
demo accounts (`demo` / `Demo1234`, `admin` / `Admin1234`, `staff` / `Staff1234`) and the same
seven sample documents plus the 18 checks-issued vouchers. It is also safe to re-run.

To change a key later: edit it in Vercel → Settings → Environment Variables, then **Redeploy**.
Changing `SESSION_SECRET` signs everyone out.

> **Why a sign-in?** The original app had no login. On a public URL that would let anyone read and edit your
> financial documents. Without a valid session the app serves only the sign-in page, and every data request is
> refused. The username a person signs in with is saved in each document's history.
>
> **How it works:** passwords are checked against salted scrypt hashes in `app_users`. After 5 wrong passwords in a
> row an account is locked for 15 minutes. A successful sign-in sets a secure, HttpOnly cookie that lasts 8 hours
> (change with `APP_SESSION_HOURS`). **Sign out** removes it. Every request is also checked against the users table,
> so disabling an account or changing its password ends its sessions straight away.
> There are no per-user roles: everyone who can sign in can do everything, including approving.

### If something goes wrong
The dashboard's database status and the Vercel logs (Deployments → latest → Logs) show the reason.

| Message / symptom | Likely cause |
|---------|--------------|
| "Sign-in is not set up yet: the SESSION_SECRET setting is missing" | `SESSION_SECRET` is not set in Vercel (or is shorter than 32 characters). Add it and redeploy. |
| "Incorrect username or password" but you are sure | No account exists yet: create one (step 5). Or run `npm run users -- list` to check the username. |
| "Too many wrong passwords" | The account is locked for 15 minutes. An administrator can unlock it right away with `npm run users -- password <username>`. |
| `Could not find the function ffs_get_user` | The SQL file was run before the sign-in update. Run the latest `database/supabase_schema.sql` again (it is safe to re-run). |
| `SUPABASE_URL is not set` / `SUPABASE_SECRET_KEY is not set` | Missing environment variable. Add it and redeploy. |
| "holds the publishable key" / "holds the anon key" | You pasted the wrong key. Use the secret / service_role key. |
| "Could not find the function … Did you run database/supabase_schema.sql" | The SQL in step 1 was not run, or was run in a different Supabase project. Run it, then try again. |
| "permission denied" or "Invalid API key" | The key belongs to a different project than the URL, or was regenerated. Copy both again from the same project. |
| Google button missing on the login page | `SUPABASE_PUBLISHABLE_KEY` is not set (the server hides the button until it is). Add it and restart/redeploy. |
| "Google sign-in is not set up yet" | Same as above: `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY` is missing. |
| `redirect_uri_mismatch` from Google | The Google client's **Authorized redirect URI** must be exactly the Supabase callback (`https://<ref>.supabase.co/auth/v1/callback`). |
| "Provider is not enabled" or "Unsupported provider" | Google is not switched on under **Authentication → Providers** in Supabase. |
| Google returns to the page but says sign-in failed | The `/auth/callback` URL (local and deployed) must be listed under **Authentication → URL Configuration → Redirect URLs**. |
| `Could not find the function ffs_oauth_user` | Re-run the latest `database/supabase_schema.sql` in the SQL Editor (safe to re-run). |
| Page loads but is unstyled or logos are missing | Check that `vercel.json` was uploaded to the repository root. |

---

## Run it on your own computer
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and fill in `SUPABASE_URL` and `SUPABASE_SECRET_KEY` (you can use the same
   Supabase project). To use the **Continue with Google** button locally, also set
   `SUPABASE_PUBLISHABLE_KEY` (see step 6). Optionally set `SESSION_SECRET` too; if you do not, a
   temporary one is used and you are signed out whenever the server restarts.
4. Create an account: `npm run create-user -- admin` (see step 5 above), or run `npm run seed-demo` for a
   ready-made `demo` / `Demo1234` account with sample Disbursement Voucher, Journal Entry Voucher and
   Subsidiary Ledger records. You can also register a new user from the login page's **Create account** link.
5. Run `npm start`, open <http://localhost:3000> and sign in.
6. `npm test` runs the automated tests (they do not need a database).

---

## What changed from the MySQL version
- The server now talks to Supabase through its API using `@supabase/supabase-js`, instead of `mysql2`.
  Each save, status change and report runs as a **database function** defined in `database/supabase_schema.sql`,
  so multi-table saves are all-or-nothing. The screens and the app's own API are unchanged.
- `database/supabase_schema.sql` replaces the MySQL schema and its migration. The unused `users` table was dropped.
- **Locked down by default:** Row Level Security is on and public access is removed from every table and function,
  so the publishable key cannot read or change anything. Only the server, holding the secret key, can.
- `api/index.js` and `vercel.json` run the Express app as a Vercel function; `backend/server.js` is for local use.
- `backend/auth.js`, `passwords.js` and `session.js` add the database sign-in (login page at `/login`, `scripts/manage-users.js` to manage accounts). `cors` was removed (the page and the API share one address).
- Timestamps are shown in the viewer's local time.
- Saving a document with no real changes now reports "no values" changed, instead of listing every nested field.

## Included features
- Analytics dashboard, document list with search and filters, and filterable reports with CSV export.
- **Per-account records**: each account only sees the documents it created. Saved Documents, reports, the
  dashboard and the Bin are all scoped to the signed-in user, so a new account starts empty. Sample records
  from `npm run seed-demo` belong to the `demo` account.
- **Per-account Activity Log** (sidebar → Activity Log): sign-ins, failed sign-ins, sign-outs, registrations
  and every document create/update/status/archive/restore, filterable by action and date. Each account only
  sees its own activity.
- Create, save, edit drafts; Draft → For Review → Approved → Completed workflow; archive and restore.
- Document history for creates, edits and status changes.
- Server-side checks: non-negative amounts, two-decimal precision, voucher totals, ledger balances,
  and balanced journal and disbursement entries.
- Print and Save as PDF with paper sizes (A0–A6, Letter, Legal, Tabloid, Executive) and orientation.
- **PAID seal**: mark a document as paid from the editor toolbar or the document list, and a red "PAID" stamp
  is shown on the form and on every printed copy / PDF. Mark it unpaid to remove the seal.
- **Bin (trash)**: delete a document to move it to the Bin (`#bin`). Bin items are hidden from Saved Documents,
  reports and the dashboard; restore them, delete them individually, or empty the whole Bin permanently.
  Delete/restore/purge actions are recorded in the Activity Log.

## Still to be aware of
- The layouts follow the supplied screenshots as closely as practical; compare them with your instructor's
  originals before submission.
- Approvals are not role-based: anyone with a sign-in can approve. Add per-user roles before using this as a real approval system.
- Locking an account after wrong passwords protects against guessing, but it also means someone who keeps typing a real username wrongly can lock that person out for 15 minutes.
- Archiving keeps a document (status Archived); deleting sends it to the Bin. Only "Delete forever" or "Empty Bin"
  removes rows permanently, and that cannot be undone.
#   F i n C o r e  
 