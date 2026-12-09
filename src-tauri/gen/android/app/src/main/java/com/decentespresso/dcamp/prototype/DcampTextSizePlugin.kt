package com.decentespresso.dcamp.prototype

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@TauriPlugin
class DcampTextSizePlugin(activity: Activity) : Plugin(activity) {
  @Command
  fun textSize(invoke: Invoke) {
    val activity = invoke.activity as? MainActivity
    if (activity == null) {
      invoke.reject("Text size has no active window")
      return
    }
    val args = invoke.getArgs()
    val choice = if (args.isNull("choice")) null else args.getString("choice")
    activity.runOnUiThread {
      if (activity.isFinishing || activity.isDestroyed) {
        invoke.reject("Text size has no active window")
        return@runOnUiThread
      }
      val current = activity.textSize(choice)
      if (current == null) invoke.reject("Unknown text size")
      else invoke.resolveObject(current)
    }
  }
}
