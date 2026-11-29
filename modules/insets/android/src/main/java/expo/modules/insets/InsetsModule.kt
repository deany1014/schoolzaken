package expo.modules.insets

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
      mapOf("top" to insets.top / d, "bottom" to insets.bottom / d)
    }
  }
}
