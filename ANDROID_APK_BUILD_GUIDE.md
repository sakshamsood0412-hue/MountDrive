# Mountain Drive — Android Debug APK

This source is prepared to package the existing Three.js/Vite game as an Android app using Capacitor 7. The APK is built by GitHub Actions, so Android Studio and a PC are not required on the phone.

## Build from an Android phone

1. Install **Termux** from F-Droid (recommended) or its official GitHub releases. Do not mix Termux with add-ons from a different source.
2. In Termux run:

   ```sh
   pkg update -y && pkg upgrade -y
   pkg install -y git gh unzip
   ```

3. Create a new **private** GitHub repository named `mountain-drive-android` in the GitHub app or browser. Do not add a README, licence or gitignore during creation.
4. Download and extract this prepared ZIP on your phone. In Termux, navigate to the extracted `mountain-drive-starter` folder. For example, if it is in Downloads:

   ```sh
   termux-setup-storage
   cd ~/storage/downloads/mountain-drive-starter
   ```

   Adjust the path if your file manager extracted it elsewhere.

5. Authenticate GitHub CLI:

   ```sh
   gh auth login
   ```

   Choose GitHub.com, HTTPS, and browser authentication. Then push the project:

   ```sh
   git init
   git add .
   git commit -m "Prepare Mountain Drive Android debug build"
   git branch -M main
   gh repo set-default YOUR_GITHUB_USERNAME/mountain-drive-android
   git remote add origin https://github.com/YOUR_GITHUB_USERNAME/mountain-drive-android.git
   git push -u origin main
   ```

   Replace `YOUR_GITHUB_USERNAME` with your GitHub username.

6. Open the repository in GitHub → **Actions** → **Build Mountain Drive Android Debug APK**. The workflow also starts automatically after the push. Wait for the run to finish successfully.
7. Open the completed workflow run, scroll to **Artifacts**, and download `Mountain-Drive-debug-apk`. Extract it to obtain `app-debug.apk`.
8. Open the APK on your phone and allow installation from that source if Android asks.

## Notes

- This is a debug APK for personal testing, not a Play Store release.
- The app uses the existing web game inside Android WebView; it is not a native rewrite.
- The supplied ZIP does not contain the seven optional recorded audio files. The game may use its fallback audio behaviour until those assets are fetched and added.
- A successful APK build proves packaging, not that every game feature works on every phone. Test startup, touch controls, audio, mission completion and frame rate on the target device.
- The Android project is generated in CI by `npx cap add android`; it is not necessary to install Android Studio on the phone.
