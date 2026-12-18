# Nursery-Guard — PHP + MySQL backend (XAMPP)

This folder is the shared backend for Nursery-Guard. A student can be registered
on one device (a tablet at the desk) and checked in on another (the door kiosk),
because both devices talk to the same MySQL database through this PHP API.

**The app never connects to MySQL itself.** The browser calls these PHP
endpoints directly over HTTPS with `fetch()`. The app's own server/edge runtime
is not involved, and no endpoint ever returns face descriptors.

---

## 1. Copy the folder into XAMPP

1. Install XAMPP and start **Apache** and **MySQL** from the XAMPP control panel.
2. Copy this whole `xampp-backend` folder into your web root, for example:
   - Windows: `C:\xampp\htdocs\nursery-guard-api`
   - macOS: `/Applications/XAMPP/htdocs/nursery-guard-api`
3. The API base URL is then `http://localhost/nursery-guard-api` — that folder
   must contain `api/`, `lib/`, `schema.sql` and `config.php`.

## 2. Import the schema

1. Open <http://localhost/phpmyadmin>.
2. **Import** → choose `schema.sql` → **Go**.
3. This creates the `nursery_guard` database and all tables. Re-running is safe.

## 3. Fill in the config

1. Copy `config.sample.php` to `config.php` (same folder).
2. Set the MySQL user/password (XAMPP default is `root` with an empty password).
3. Put the exact origin of your app in `allowed_origins`, e.g.
   `https://preview-1796671333690240957.vibepreview.app` and
   `http://localhost:8080`. CORS rejects any other origin.
4. Keep `require_https` => true for anything except `localhost`.
5. Set `timezone` to the school's zone (default `Asia/Manila`, UTC+8). "Today",
   the 10-minute no-repeat rule and every stored timestamp use it, so a 07:00
   check-in counts on that day — not the UTC day before. The MySQL session is
   set to the same offset automatically.

`config.php` is blocked from direct web access by `.htaccess`, and `lib/` is
blocked entirely — those files are only ever `require`d by the endpoints.

## 4. Enable HTTPS (required for the tablet at the door)

Browsers only allow camera access on `https://` or `localhost`, so the door
tablet must reach the API over HTTPS:

- **Easiest:** put the folder behind a tunnel/reverse proxy with a real
  certificate (e.g. a school subdomain) and use that URL.
- **Local network:** create a self-signed certificate for the XAMPP host, enable
  `mod_ssl`, and trust the certificate on the tablet.
- While testing on the same PC, `http://localhost/...` is accepted.

## 5. Connect the app

In Nursery-Guard, sign in as the Head Admin → **Settings** → **Shared database**:

1. **Backend URL**: the folder URL, no trailing slash
   (e.g. `https://school.local/nursery-guard-api`).
2. **Test connection** → should report `nursery-guard 1.0.0`.
3. **Database admin** → *Create the first admin* (only once, while the database
   has no admin), then sign in. This is the API admin used to authorize devices
   and to import students.
4. **Authorized devices** → create a token for each device:
   - `Door tablet` → kind **Kiosk**
   - `Front desk` → kind **Registration**
   Copy the token immediately — it is shown only once.
5. On each device, open Settings → Shared database, paste the URL and that
   device's token, then **Save on this device**.

## 6. Import students that were registered in a browser

Settings → **Import students from this browser** → *Import students from this
browser*. Run it **on the browser where the students were originally
registered**. It reports how many were imported, skipped (already there) and
flagged. Conflicts (same Student ID with different data, or a face that already
belongs to another student) are stored in `import_conflicts` for review and are
never overwritten. Repeat imports are safe — nothing is duplicated.

---

## Endpoints

| Endpoint | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `api/ping.php` | GET | none | Connection test, returns service + version |
| `api/admin_setup.php` | POST | none (only while `admins` is empty) | Create the first API admin |
| `api/admin_login.php` | POST | none | Email + password → bearer session |
| `api/devices.php` | GET / POST / DELETE | admin | List, create, revoke device tokens |
| `api/register.php` | POST | device or admin | Save a student + descriptors + pickup people |
| `api/match.php` | POST | device or admin | Match one live descriptor (rate limited) |
| `api/attendance.php` | POST / DELETE | device or admin | Save a check-in/out, set pickup person, undo |
| `api/import.php` | POST | admin | One-time import from browser storage |

Every error looks like `{ "ok": false, "error": { "code", "message" } }`; every
success is `{ "ok": true, ... }`.

## Security notes

- Passwords are stored with `password_hash()` (bcrypt); device and admin tokens
  are stored only as SHA-256 hashes.
- Every request needs `Authorization: Bearer <admin session or device token>`.
- CORS is limited to `allowed_origins`; plain HTTP is rejected off localhost.
- Descriptors are validated as exactly 128 finite numbers and are never returned.
- `/api/match.php` is rate limited per device per minute; sign-in per IP.
- Photos are capped at `max_photo_bytes` (1.5 MB by default).

---

## Two-device test checklist

Use a consenting adult as the test participant.

1. **Device A (registration device)** — authorize it with a *Registration*
   token in Settings → Shared database, then register the test participant with
   three face photos and the consent checkbox. The success screen must say the
   details are saved in the school database.
2. **Device B (kiosk)** — authorize it with a *Kiosk* token (a different token),
   open **Face Check-In** (or Kiosk mode) and scan the same person.
3. Confirm the **correct record** appears (right name, class and photo) without
   registering again on device B.
4. Confirm the check-in is saved **once**: `SELECT * FROM checkins WHERE
   student_id = '...'` shows a single row, and scanning again within 10 minutes
   does not add another.
5. **Refresh device B** and open the teacher dashboard: the check-in is still
   there (it came from the database, not from that browser's storage).
6. Pull the network cable / stop Apache and scan again: the app must say
   **"Unable to check registration. Please ask a staff member."** — not
   "No match found".
7. Revoke device B's token in Settings and scan again: same unavailable message.
8. Try registering the same face again on device A: the server blocks it with
   the duplicate-face warning and nothing is written.

## Troubleshooting

- `db_unavailable` → MySQL is not running, or `config.php` has the wrong
  user/password.
- `origin_not_allowed` → add the app's exact origin to `allowed_origins`.
- `https_required` → the API is being called over plain HTTP from a non-localhost
  host; use HTTPS.
- `invalid_token` → the device token was revoked or pasted incorrectly.
