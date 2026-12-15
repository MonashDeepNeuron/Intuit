# Build Intuit on macOS

## Local build on a Mac

Start from the checked-out mobile foundation source. Use Node.js 24, npm, and Xcode 26 or later. Install an iOS simulator runtime under Xcode > Settings > Components. Use an iPadOS 17.4 or later runtime for the first tests, as the bundled PDF reader needs Promise.withResolvers(). The generated Capacitor template starts with a 15.0 deployment target. Set the App target's iOS Deployment Target to 17.4 or later before testing a minimum supported version or preparing a release. Check that the installed Xcode supports the connected iPadOS version and the App Store submission SDK requirement before planning a beta. [Capacitor environment setup](https://capacitorjs.com/docs/v8/getting-started/environment-setup) · [Xcode compatibility](https://developer.apple.com/xcode/system-requirements) · [Apple SDK requirements](https://developer.apple.com/support/upcoming-requirements/)

1. Open Xcode once and complete its component and license setup. Select the full Xcode installation under **Xcode > Settings > Locations > Command Line Tools**. Confirm in Terminal with `xcodebuild -version` and `node --version`.
2. From the repository root, install the locked npm dependencies and build the bundled frontend.

   ```sh
   npm ci
   npm run mobile:build
   ```

3. For each developer’s first local iOS setup, choose a provisional reverse-DNS ID. The checked-in `dev.intuit.mobile` value is a placeholder. For device development, replace it locally in `capacitor.config.ts` with a unique identifier your development team can use. Coordinate before registering a permanent identifier or enabling automatic provisioning under an organisation account.

   ```sh
   npx cap add ios --packagemanager SPM
   npx cap sync ios
   npx cap open ios
   ```

   Use `cap add ios` once per local checkout. The Swift Package Manager option selects the tested scaffold and needs no CocoaPods setup for this foundation. Open the generated `App` project through the CLI and let Xcode resolve Swift packages. `ios/` is generated and ignored during this phase. For subsequent asset or plugin changes, run `npm run mobile:build` and `npx cap sync ios`, then reopen the same project. If changing the ID after generation, also update the App target’s **Bundle Identifier** in Xcode and confirm it matches the intended local ID. [Capacitor iOS setup](https://capacitorjs.com/docs/v8/ios)

4. In Xcode choose the **App** scheme and an iPad simulator destination, then use **Product > Run**. Simulator installation does not require an App Store Connect record. Rotate between portrait and landscape. Test offline launch, drawing, finger pinch, node creation, typed mock replies and PDF import using synthetic files copied or dragged into the simulator.
5. For a physical iPad, connect and trust the Mac, pair the device in Xcode and enable **Developer Mode** on the iPad if prompted. In Xcode, select the App target’s **Signing & Capabilities** tab, the authorised development team and the intended development bundle ID. For a provisional build, use **Automatically manage signing** under the permitted development team, or use the team’s approved provisioning procedure. Automatic signing may register the development identifier or device. Select the iPad and use **Product > Run**. A free Apple Personal Team may allow limited local device testing. TestFlight requires Apple Developer Program access. [Run on a simulator or device](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices) · [Apple Developer Program](https://developer.apple.com/programs/)

The bundled build starts with the offline Mock Tutor. No provider key, network or separate backend is required for this build. For any prototype intended to reach a live backend, first complete the access-control and privacy gates in the [readiness notes](APP_STORE_READINESS.md).

## TestFlight procedure after team approval

1. Confirm the publisher, permanent bundle ID, Apple Developer Program team, App Store Connect roles, signing custody and permission to distribute. Confirm the required SDK for the upload date. Create the matching App Store Connect record under the approved team.
2. Build and synchronise the frontend again. In Xcode choose the agreed bundle ID, increment the build number, verify version, deployment target, iPad support, orientations and signing for the Archive configuration.
3. Select a generic iOS device destination and choose **Product > Archive**. In Organizer, validate the archive and use **Distribute App > App Store Connect > Upload** under the team’s signing process. Resolve export-compliance and metadata questions in App Store Connect. [Apple upload instructions](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/) · [Capacitor App Store deployment](https://capacitorjs.com/docs/v8/ios/deploying-to-app-store)
4. Assign the processed build to internal testers. For external testers, provide beta review information and submit the build for TestFlight App Review when required. Verify exactly which features and data flows are enabled in that build. [TestFlight](https://developer.apple.com/testflight/)

## iPad interaction checklist

- **Simulator and physical device.** Record Xcode and OS versions and the device model. On the installed shell, cold-launch in airplane mode, ask a typed mock question, pin a reply through lasso, create and revisit a node, import and place PNG and text PDF samples, and rotate with the file drawer open.
- **Finger and Pencil.** On physical hardware compare light/heavy pressure, a fast stroke and an interrupted stroke. Rest a palm while writing. Switch Pencil to finger and two-finger pinch/pan, then draw again. Check unintended marks, lost pointer capture and lasso bounds after zoom or rotation.
- **Keyboard and safe areas.** In portrait, landscape and supported split layouts, check the software keyboard, hardware keyboard focus, safe-area insets, Files panel and readable tutor replies. Repeat after backgrounding the app. Exercise pinch and Pencil while the keyboard is dismissed.
- **WKWebView and PDF.** With Web Inspector on a development build, check that the bundled worker and standard font assets load from the app origin. Test an embedded-font PDF, a standard-font PDF, a multipage document and a picker cancellation. Record the fallback or warning if the worker runs on the main thread.

Windows verification generated and synchronised the local Swift Package Manager Xcode scaffold and compared the copied web assets. Xcode compilation, signing, simulator and device installation, and TestFlight upload remain Mac steps.
