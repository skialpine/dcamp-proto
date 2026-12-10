package com.decentespresso.dcamp.prototype

import android.app.Activity
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

@TauriPlugin
class DcampNotificationPollPlugin(activity: Activity) : Plugin(activity) {
  private val appContext = activity.applicationContext

  @Command
  fun configurePoll(invoke: Invoke) {
    val activity = invoke.activity ?: return invoke.reject("Notifications have no active window")
    val args = invoke.getArgs()
    val member = if (args.isNull("member")) null else args.getString("member")
    val origin = args.getString("origin")
    val ask = args.getBoolean("ask")
    activity.runOnUiThread {
      if (activity.isFinishing || activity.isDestroyed) {
        invoke.reject("Notifications have no active window")
        return@runOnUiThread
      }
      try {
        AndroidNotificationPoll.configure(activity, member, origin, ask)
        invoke.resolveObject(true)
      } catch (_: IllegalArgumentException) {
        invoke.reject("Invalid notification account or origin")
      }
    }
  }

  @Command
  fun pollStatus(invoke: Invoke) {
    invoke.resolveObject(AndroidNotificationPoll.status(appContext))
  }

  @Command
  fun pollDelivered(invoke: Invoke) {
    val member = invoke.getArgs().getString("member")
    invoke.resolveObject(AndroidNotificationPoll.deliveredIds(appContext, member))
  }

  @Command
  fun previousPollOptIn(invoke: Invoke) {
    val previous = AndroidNotificationPoll.previousOptIn(appContext, invoke.getArgs().getString("member"))
    if (previous == null) invoke.resolve() else invoke.resolveObject(previous)
  }
}
