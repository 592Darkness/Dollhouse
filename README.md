# Soul Engine

Generated Android Trusted Web Activity (TWA) project for **Soul Engine**.

![App icon](app/src/main/ic_launcher-playstore.png)

## Project Summary

| Field | Value |
| --- | --- |
| App name | Soul Engine |
| Short name | Soul Engine |
| Package ID | `com.dollhouse.app` |
| Website URL | https://dollhouse-production-78ff4180.up.railway.app/ |
| Verified host | dollhouse-production-78ff4180.up.railway.app |
| Description | Your own personally created soul. |
| Version code | 1 |
| Version name | 0.7.0 |
| Generated at | 2026-12-09 13:46:39 UTC |

## What This Project Contains

- Native Android wrapper for your website using Trusted Web Activity.
- App launcher icons generated from the uploaded logo.
- Manifest, strings, package ID, and TWA config updated from the builder form.
- GitHub Actions workflow to build signed release APK and Play Store AAB artifacts.
- Included default keystore for a new app build.

## Download APK and AAB From GitHub Actions

1. Open this repository on GitHub.
2. Go to the **Actions** tab.
3. Open the latest **Build Android TWA (APK & AAB)** workflow run.
4. Download the artifacts:
   - `TWA-Release-APK` for direct APK testing.
   - `TWA-Release-AAB` for Google Play Console upload.

## Signing Details

This new app project can build with the included default keystore:

| Setting | Value |
| --- | --- |
| Keystore file | `app/keystore/keystore.jks` |
| Store password | `androidpassword` |
| Key alias | `myalias` |
| Key password | `androidpassword` |

For production releases, create and safely back up your own signing key.

## App Version

The project uses version code **1** and version name **0.7.0**. For your first release, start with version code 1. For every Play Store update, increase the last version code shown in Play Console by one. Choose a user-friendly version name such as `1.0.1`.

## Domain Verification

The generated project includes an `assetlinks.json` file for its bundled default keystore:

- `assetlinks.json`
- `.well-known/assetlinks.json`

To verify the TWA domain, publish the correct association at:

```text
https://dollhouse-production-78ff4180.up.railway.app/.well-known/assetlinks.json
```

Default SHA-256 fingerprint:

```text
8B:C3:6C:62:6F:DC:28:A7:4A:95:E6:A6:C0:8E:17:AB:F8:84:CD:EE:CC:FD:79:45:57:4C:73:75:78:0F:D8:BF
```

If you use Google Play App Signing, use the app signing certificate fingerprint from Play Console for the website association.

## Local Build Commands

```bash
./gradlew assembleRelease
./gradlew bundleRelease
```

Build outputs:

- APK: `app/build/outputs/apk/release/app-release.apk`
- AAB: `app/build/outputs/bundle/release/app-release.aab`
