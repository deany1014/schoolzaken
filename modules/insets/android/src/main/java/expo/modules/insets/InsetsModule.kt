package expo.modules.insets

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

// Returns the real margins of the status bar and navigation bar (in dp).
class InsetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Insets")

    Function("get") {
      val view = appContext.currentActivity?.window?.decorView
        ?: return@Function null
      val insets = ViewCompat.getRootWindowInsets(view)
        ?.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
        ?: return@Function null
      val d = view.resources.displayMetrics.density
      mapOf("top" to insets.top / d, "bottom" to insets.bottom / d, "left" to insets.left / d, "right" to insets.right / d)
    }

    // Installed version of this app (versionName + versionCode).
    Function("appInfo") {
      val ctx = appContext.reactContext ?: return@Function null
      val info = ctx.packageManager.getPackageInfo(ctx.packageName, 0)
      mapOf("version" to (info.versionName ?: ""), "build" to PackageInfoCompat.getLongVersionCode(info).toString())
    }

    // May this app ask Android to install an APK? (The "install unknown apps" switch.)
    Function("magInstalleren") {
      val ctx = appContext.reactContext ?: return@Function false
      Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ctx.packageManager.canRequestPackageInstalls()
    }

    // Opens the "install unknown apps" switch for this app.
    Function("openInstallatieToestemming") {
      val ctx = appContext.reactContext ?: return@Function false
      val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(intent)
      true
    }

    // Hands a downloaded APK (in the app's cache folder) to Android's installer. Android itself
    // checks that it is signed with the same key as the installed app, or refuses the update.
    Function("installeerApk") { pad: String ->
      val ctx = appContext.reactContext ?: return@Function false
      val bestand = File(Uri.parse(pad).path ?: pad)
      if (!bestand.canonicalPath.startsWith(ctx.cacheDir.canonicalPath) || !bestand.exists()) return@Function false
      val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.FileSystemFileProvider", bestand)
      val intent = Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      ctx.startActivity(intent)
      true
    }
  }
}
