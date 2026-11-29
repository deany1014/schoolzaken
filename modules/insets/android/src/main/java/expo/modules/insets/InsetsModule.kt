package expo.modules.insets

import androidx.core.content.pm.PackageInfoCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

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
  }
}
