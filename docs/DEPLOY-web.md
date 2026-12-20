# Putting Gym Buddy online

This guide puts the app on Cloudflare Pages, with an optional lock so that only
the email addresses you list can open it. Any static host works; the steps
below are for Cloudflare. You do not need the command line for the Cloudflare
part. Cloudflare's menus change from time to time, so the menu names below may
differ a little from what you see.

## 1. Build the app

In the project folder run:

    npm install
    npm run build

This creates a folder called `dist`. That folder is the whole website.
(`dist` contains a file called `_headers`; Cloudflare reads it to set caching
and "do not index" rules. Leave it there.)

## 2. Put `dist` on Cloudflare Pages

1. Create a free Cloudflare account and log in to the dashboard.
2. Find Workers & Pages (or just "Pages") and choose to create a new Pages
   project.
3. Choose **Direct Upload** (upload assets), give the project a name, and drag
   the `dist` folder in. Then deploy.
   (Alternative: connect a Git repository. Then set the build command to
   `npm run build` and the output folder to `dist`.)
4. You get an address like `your-name.pages.dev`. If you want it locked, do
   step 3 before you share it: until then anyone with the link can open the app.

The app works at the root of the address and also from a sub-folder, so you can
change your mind about the address later without rebuilding.

## 3. Optional: lock it with Cloudflare Access

1. In the Cloudflare dashboard open **Zero Trust** (you may be asked to pick a
   team name and a plan; the free plan covers a small number of users).
2. Go to **Access > Applications** and add an application of type
   **Self-hosted**.
3. Set the application domain to your `your-name.pages.dev` address. If the
   project also has preview addresses (like `abc123.your-name.pages.dev`),
   protect those as well, for example with a wildcard such as
   `*.your-name.pages.dev`.
4. Create a policy with the action **Allow**. Under the rules, choose
   **Emails** and list the email address of each person who may use the app.
5. Make sure the login method **One-time PIN** is enabled (under Zero Trust
   settings > Authentication). People type their email, receive a code, and
   enter it.
6. Save. Open the address in a private browser window and check that you are
   asked for your email first.
7. Set a long **Session Duration** for the application (for example one month),
   so people are not asked for a new code every day.

## 4. Install on a phone

### Android

1. Open the address in Chrome (and sign in, if you locked it).
2. Open the Chrome menu (three dots) and choose **Add to Home screen** (or
   **Install app**).
3. Open Gym Buddy from the new icon.

### iPhone

1. Open the address in **Safari** (and sign in, if you locked it).
2. Tap **Share**, then **Add to Home Screen**.
3. Open Gym Buddy from the new icon and only then start using it. Do this
   **before entering any data**: the home screen app keeps its history, settings
   and files separately from Safari, and may ask you to sign in once more.

### Offline use

Open the app once online and give it a moment to finish downloading. After that
it starts without internet with all screens, exercises and the coach. Photo
measurement needs one online use first (section 7). Voice depends on the Greek
voice installed on the phone. With Access, the sign-in step needs internet, and
the login expires after the Access session length, so you may be asked for a new
code now and then.

## 5. Updating the app

1. Change the project, then run `npm run build` again.
2. In Cloudflare Pages open the project and upload the new `dist` folder as a
   new deployment (or push to Git if you connected a repository).
3. Phones pick up the new version the next time they open the app online; they
   may need to be closed and reopened once.

`_headers` also sends a `Content-Security-Policy` that only allows the app to
connect to its own address (it stops the photo measurement library from sending
usage logs). `404.html` makes Cloudflare answer "not found" for missing files
instead of returning the app page.

If you regenerate the body files (`models/body/body.json` or `body.bin`), the
service worker version in `public/sw.js` (`VERSION`) must be raised first, or
phones will keep the old files. The same applies to any change to other files
that are not renamed with a hash: `models/body/*` and `vendor/*`. Only the
hashed files in `assets/` update by themselves.

## 6. Who can reach the site

- Everything is plain static files. Without Access, anyone who knows or guesses
  the link can open the app and download any file.
- The site tells search engines not to index it (`noindex`), but that is only a
  request, not protection.
- Access protects the web address you configured. If you add another address
  (a custom domain, preview addresses) it is open until you add it to the Access
  application.
- If you publish the app, ship the licence notices with it (see the "License"
  section of the README).

## 7. First use of photo measurement downloads about 24 MB

The first time someone uses the photo measurement feature, the phone
downloads about 24 MB (the pose model and its engine). After that it is stored
on the phone for reuse. Do this on Wi-Fi.

On the web app the MediaPipe files (`public/vendor/mediapipe`, about 25 MB) are
cached only after that first use. So photo measurement needs one online use
first; after that it also works offline. The Capacitor (Android APK) build is
not affected.

## Notes

- `posecheck.html` is a developer tool. It is available with `npm run dev` but
  is not included in the production build.
- Nothing in this guide has been deployed or tested on Cloudflare itself; the
  build was checked locally only.
