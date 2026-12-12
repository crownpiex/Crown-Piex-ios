LUMEN DRIFT - Android project (WebView wrapper, fully offline)

BUILD THE APK (easiest):
 1. Install Android Studio (free): https://developer.android.com/studio
 2. File > Open > select this folder. Let Gradle sync finish (first time downloads ~1GB).
 3. Build > Build Bundle(s) / APK(s) > Build APK(s)
 4. APK appears at app/build/outputs/apk/debug/app-debug.apk
    Copy to phone, allow "install unknown apps", tap to install.

COMMAND LINE (needs JDK 17 + Android SDK, then run `gradle wrapper` once):
    ./gradlew assembleDebug

Game files live in app/src/main/assets/ - edit them and rebuild.
For Play Store: Build > Generate Signed Bundle (AAB).
