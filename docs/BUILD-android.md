# Building the Android app (sideload)

This makes an Android app (an .apk file) that you install directly on a phone.
It is not set up for the Play Store. The app is the same web app wrapped with
Capacitor. The app id is `app.gymbuddy`.

The standard build is a **signed release APK**. All commands below are
PowerShell, run from the project folder. Replace these placeholders with your
own folders:

- `<ANDROID_SDK>`: your Android SDK folder
- `<KEYSTORE_DIR>`: a folder outside the project for the signing key

**Older builds with a different app id:** Android treats them as a different
app, so this one does not update them. Uninstall the old app first. A debug
build of this app must also be uninstalled before the release APK is installed
(the signatures differ). **Uninstalling erases the app's data on that phone**:
settings, history, favourites and the stored photos/avatar. The app has no
export, so tell people before they do it.

## One-time setup

1. Install Node (24 or newer: the Capacitor CLI requires it) and a JDK 21 or
   newer. JDK 17 fails with "invalid source release: 21". Android Studio
   bundles one (`C:\Program Files\Android\Android Studio\jbr`, Java 25).
2. Install Android Studio from https://developer.android.com/studio. It
   installs the Android SDK for you. Accept the default options.
3. In the project folder run `npm install`.
4. Open Android Studio once and finish its first-run wizard so it downloads the
   SDK (default folder `%LOCALAPPDATA%\Android\Sdk`). The project needs
   **Android SDK Platform 37** (compileSdk/targetSdk 37, minSdk 26), the matching
   Build-Tools and Platform-Tools (SDK Manager > SDK Platforms / SDK Tools).
   Gradle 9.8.2 is downloaded automatically on the first sync (needs internet and
   a few GB of disk).
5. Create `android/local.properties` (gitignored, forward slashes):

       sdk.dir=<ANDROID_SDK>

## Create the signing key (once)

The keystore lives OUTSIDE the project. `keytool` asks for a password and your
name; do not put the password on the command line.

    New-Item -ItemType Directory -Force "<KEYSTORE_DIR>"
    & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "<KEYSTORE_DIR>\gym-buddy-release.jks" -keyalg RSA -keysize 2048 -validity 10000 -alias gymbuddy

Then create `android\keystore.properties` (gitignored):

    notepad android\keystore.properties

with these four lines, using your own password:

    storeFile=<KEYSTORE_DIR>/gym-buddy-release.jks
    storePassword=YOUR_PASSWORD
    keyAlias=gymbuddy
    keyPassword=YOUR_PASSWORD

- Use forward slashes in `storeFile`. A backslash is an escape character in
  this file, so a backslash in a password must be written twice.
- Use an ASCII password (the file is not read as UTF-8).
- `keytool` uses one password for both the store and the key by default.
- A properties file kept elsewhere also works:
  `.\android\gradlew.bat -p android assembleRelease "-PkeystorePropertiesFile=<KEYSTORE_DIR>/keystore.properties"`

**Back up the `.jks` file and its password now** (password manager plus a second
place such as a USB stick or private cloud storage). If you lose either one you
can never update the installed app: everyone has to uninstall it and loses their
data. Never commit or send these files.

## Build the signed release APK

Run these after ANY change to the web code. `cap:sync` builds the web app and
copies it into `android/`; if you skip it the APK contains the old version.

    npm run cap:sync
    $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
    $env:ANDROID_HOME = "<ANDROID_SDK>"
    .\android\gradlew.bat -p android assembleRelease

The APK is `android\app\build\outputs\apk\release\app-release.apk`. Without
`keystore.properties` the release build stops with "Release signing is not set
up"; it never produces an unsigned APK.

Check the signature (the certificate must be yours, not "Android Debug"; use
the Build-Tools version you have installed):

    & "<ANDROID_SDK>\build-tools\36.0.0\apksigner.bat" verify --print-certs android\app\build\outputs\apk\release\app-release.apk

Install on a phone connected by USB (USB debugging on):

    & "<ANDROID_SDK>\platform-tools\adb.exe" install -r android\app\build\outputs\apk\release\app-release.apk

Android Studio's Build > Generate Signed Bundle / APK also works with the same
keystore. A debug build (`.\android\gradlew.bat -p android assembleDebug`) needs
no keystore and is for development only; do not share it.

## Sharing the APK

You can send the .apk to another person directly (messaging app, email, a
shared link or a USB cable). If you distribute it, the licence notices are
included in the app.

## Installing on a phone

If the phone has an older or debug build, uninstall it first (this erases its
data, see the top of this page).

1. Open the .apk on the phone.
2. Android asks to allow "Install unknown apps" for the app you opened it
   from (for example Chrome or Files). Turn it on for that app only
   (Settings > Apps > Special access > Install unknown apps).
3. Tap Install. You can turn the permission off again afterwards.
4. If Play Protect warns, choose "Install anyway" (a sideloaded app has not been
   scanned by Google).

## Updating

1. Open `android/app/build.gradle` and raise `versionCode` by 1
   (for example 1 to 2) and change `versionName` (for example "1.1"). This is
   required for every update you send out; a phone rejects a lower number.
2. Build the signed release APK again (see above).
3. Send the new .apk. Installing it over the old one keeps the data, as long
   as it is signed with the SAME keystore.

## App icon and splash screen

They are generated by `scripts/make-icons.mjs` (`npm run icons`). Do not edit
the PNG files by hand.

## Things to check on a real phone

- Daily reminder (Settings): turn it on, allow notifications, and check that it arrives within an hour after the set time,
  also after a restart. Some makers' battery savers block it. It arrived in time on an Android 16 phone
  (`docs/phone-test-2026-12-27.md`); after a restart it is checked on an Android 15 emulator only.
- Launcher icon and splash screen.
- Photo measurement (MediaPipe). Checked on an Android 15 emulator: it works and sends nothing out (see
  `public/vendor/mediapipe/PROVENANCE.md`). Speed and memory on a real phone are not checked yet.
- Greek (el-GR) voice: the Android WebView has no `speechSynthesis`, so the
  app uses the native plugin `@capacitor-community/text-to-speech`. After
  pulling a change run `npm install` and `npm run cap:sync` before
  building. The phone needs a Greek voice installed in its text-to-speech
  settings (Google Speech Services); without it the app shows the missing
  Greek voice hint. The voice picker is hidden in the app (the phone engine
  chooses); the speed slider works. The `<queries>` TTS entry is already in
  AndroidManifest.xml. On an Android 16 phone the engine spoke
  Greek with its offline voice (2026-12-27); how it sounds is not judged yet.
- Internet traffic: only HTTPS is allowed; backups are turned off for privacy.
