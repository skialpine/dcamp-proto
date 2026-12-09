package com.decentespresso.dcamp.prototype

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@TauriPlugin
class DcampSharePlugin(activity: Activity) : Plugin(activity) {
  @Command
  fun shareLink(invoke: Invoke) {
    val activity = invoke.activity
    if (activity == null) {
      invoke.reject("Share sheet has no active window")
      return
    }
    val url = invoke.getArgs().getString("url")
    activity.runOnUiThread {
      if (activity.isFinishing || activity.isDestroyed || !activity.hasWindowFocus()) {
        invoke.reject("Share sheet has no active window")
        return@runOnUiThread
      }
      val send = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, url)
      }
      try {
        activity.startActivity(Intent.createChooser(send, null))
        invoke.resolve()
      } catch (_: ActivityNotFoundException) {
        invoke.reject("No app can share this link")
      }
    }
  }
}
