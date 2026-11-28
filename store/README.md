# Publishing ChemEdit and ChemGame to app stores

Both apps are installable web apps (PWAs) at `https://ruzx.github.io/chemedit/` and `https://ruzx.github.io/chemgame/`. The store versions are thin packages that open these same pages:

- you don't upload app code to the stores;
- when you push an update to the website, every installed copy (browser, Windows, Android) gets it automatically;
- you only build a new store package when the name, icon or package settings change.

PWABuilder (https://www.pwabuilder.com, made by Microsoft) builds the packages for you. In this folder:

| Folder | Contents |
|---|---|
| `chemedit/`, `chemgame/` | `icon-512.png`, `feature-graphic-1024x500.png` (Google Play), screenshots (phone `*-narrow.png` 1080×1920, desktop `*-wide.png` 1920×1080) |
| `listing.md` | Store texts ready to paste: names, short and long descriptions, keywords, category |

| | ChemEdit | ChemGame |
|---|---|---|
| URL | https://ruzx.github.io/chemedit/ | https://ruzx.github.io/chemgame/ |
| Android package ID | `io.github.ruzx.chemedit` | `io.github.ruzx.chemgame` |
| Privacy policy | https://ruzx.github.io/privacy/ | same |
| Category | Education | Education |

Before you start, push the website and check that both apps open at the URLs above.

---

## 1. Microsoft Store (Windows) — free, easiest

1. **Developer account:** https://storedeveloper.microsoft.com → *Get started* → **Individual developer (free)**. Sign in with a personal Microsoft account and verify your ID.
2. **Reserve the names.** In Partner Center → *Apps and games* → *New product* → *MSIX or PWA app*, reserve **ChemEdit**. If it's taken, try "ChemEdit – Chemical Structures". Do the same for **ChemGame**.
3. For each app, open *Product management → Product identity* and copy three values: **Package ID**, **Publisher ID** (`CN=…`) and **Publisher display name**.
4. On https://www.pwabuilder.com:
   - enter `https://ruzx.github.io/chemedit/` and click *Start*;
   - check the report card (should be all green);
   - click *Package for stores → Windows → Generate package*;
   - paste the three values from step 3 and keep the other defaults;
   - download the zip, which holds the `.msixbundle` plus a `.classic.appxbundle`.
5. Back in Partner Center → *Start your submission*:
   - **Packages:** upload both files from the zip.
   - **Store listing:** paste the texts from `listing.md`; add the four desktop screenshots (`*-wide.png`) and the 512 px icon.
   - **Properties:** category Education; privacy policy URL `https://ruzx.github.io/privacy/`.
   - **Age ratings:** answer the short questionnaire. No violence, no user content, no data collected, so it comes out as rated for everyone.
   - **Pricing:** free.
6. Submit. Certification usually takes 1–3 days.
7. Repeat for ChemGame.

**Updates:** website changes reach Store users automatically. Generate and upload a new package (with a higher version number) only when you change the name, icon or manifest settings.

**File types:** the ChemEdit package carries the manifest's file handlers (`.mol .mdl .sdf .sd .rxn .cdxml .ket .chemedit .smi .smiles`). After installing, right-click a file → *Open with* → ChemEdit → *Always*. Test this once after your first install.

---

## 2. Google Play (Android) — $25 once, needs a 14-day test

1. **Developer account:** https://play.google.com/console, personal account, one-time US$25, plus ID verification.
2. On https://www.pwabuilder.com:
   - enter the app URL and click *Package for stores → Android → Generate package*;
   - set the fields:

     | Field | ChemEdit | ChemGame |
     |---|---|---|
     | Package ID | `io.github.ruzx.chemedit` | `io.github.ruzx.chemgame` |
     | App name | ChemEdit | ChemGame |
     | Launcher name | ChemEdit | ChemGame |
     | Version | 1.0.0 (version code 1) | 1.0.0 (version code 1) |

   - signing key: **Create new**, and fill in your name and organisation;
   - download the zip. It contains:
     - `app-release-bundle.aab`, which you upload;
     - `signing.keystore` and `signing-key-info.txt`;
     - `assetlinks.json`.

   > **Keep `signing.keystore` and `signing-key-info.txt` safe** (password manager plus a backup). Without them you can never update the app.

3. **Prove the site is yours** (removes the browser address bar inside the app):
   - open `.well-known/assetlinks.json` in the **ruzx.github.io** repo;
   - replace the first `PASTE_…` placeholder for that app with the SHA-256 fingerprint from `signing-key-info.txt` (or from PWABuilder's `assetlinks.json`).
4. In Play Console, create the app (Free, App), then:
   - **Test and release → Closed testing:** create a track, upload the `.aab`, add testers by email list, send them the opt-in link.
   - Copy the **App signing key SHA-256** from *Test and release → App integrity*. Paste it as the second fingerprint for that app in `.well-known/assetlinks.json`, then commit and push the site.
5. **New personal accounts must keep at least 12 testers opted in for 14 days in a row** before applying for production. Students or colleagues with Android phones work well; recruit about 15 in case some drop out.
6. Meanwhile, fill in the app content forms:
   - **Privacy policy:** `https://ruzx.github.io/privacy/`
   - **Data safety:** *No data collected, no data shared*. The optional name lookup sends only the typed chemical name and no user data. If you want to be cautious, declare "App activity → other: chemical name search, not linked to user, optional".
   - **Ads:** No.
   - **Target audience:** 13+ (choosing under 13 adds extra Families-policy requirements).
   - **Content rating:** questionnaire, category Education/Reference; everything "No".
   - **Store listing:** texts from `listing.md`, the 512 px icon, the feature graphic and at least two phone screenshots (`*-narrow.png`).
7. After 14 days: *Apply for production*, answer the questions about your test, then roll out.

**Updates:** as with Windows, website changes appear immediately. Upload a new `.aab` (higher version code, **same keystore**) only for name, icon or package changes.

**On Android, files open only from inside the app.** Opening `.mol` files from the phone's Files app would need a native Android app.

---

## 3. Apple App Store (iPhone/iPad) — not recommended for now

You'd need:
- a Mac with Xcode;
- the US$99/year Apple Developer Program;
- a native wrapper.

Apple often rejects "website in a wrapper" apps (guideline 4.2). iPhone and iPad users can already install both apps from Safari: *Share → Add to Home Screen*.

---

## 4. Opening files by double-click (Windows, macOS, ChromeOS)

Install ChemEdit from Chrome or Edge (the install icon in the address bar) or from the Microsoft Store. It then registers as a handler for `.mol .mdl .sdf .sd .rxn .cdxml .ket .chemedit .smi .smiles`.

1. Right-click a file → *Open with* → *Choose another app* → **ChemEdit** → *Always*. The first time, the browser asks whether ChemEdit may open that file type; allow it.
2. The file opens in the ChemEdit editor. **Save** writes straight back to the same file, in its own format.

`.svg` is deliberately not claimed, so normal images keep opening in your image viewer. ChemEdit SVGs stay editable from the library, or with *Open with → ChemEdit*.

---

## Release checklist (every time)

1. `npm run site` in `chemeditnew` (rebuilds both apps into the site repo), then commit and push `ruzx.github.io`.
2. Open both apps once and check them. Installed copies update on their next launch.
3. Store packages need rebuilding only if the name, icon, colours or package settings changed.
