package com.decentespresso.dcamp.prototype

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging

internal class FcmBridge(private val activity: MainActivity) {
  private val permissionRequests = mutableListOf<(String?, String?) -> Unit>()
  private val permission = activity.registerForActivityResult(
    ActivityResultContracts.RequestPermission()
  ) { granted ->
    val requests = permissionRequests.toList()
    permissionRequests.clear()
    for (onResult in requests) {
      if (granted) fetchToken(onResult) else onResult(null, "notification_permission_denied")
    }
  }

  fun start(onResult: (token: String?, error: String?) -> Unit): Boolean {
    return Handler(Looper.getMainLooper()).post {
      if (activity.isFinishing || activity.isDestroyed) {
        onResult(null, "fcm_unavailable")
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) !=
        PackageManager.PERMISSION_GRANTED
      ) {
        permissionRequests.add(onResult)
        if (permissionRequests.size == 1) {
          try {
            permission.launch(Manifest.permission.POST_NOTIFICATIONS)
          } catch (_: IllegalStateException) {
            permissionRequests.clear()
            onResult(null, "fcm_unavailable")
          } catch (_: SecurityException) {
            permissionRequests.clear()
            onResult(null, "fcm_unavailable")
          }
        }
      } else {
        fetchToken(onResult)
      }
    }
  }

  private fun fetchToken(onResult: (String?, String?) -> Unit) {
    if (!NotificationManagerCompat.from(activity).areNotificationsEnabled()) {
      onResult(null, "notification_permission_denied")
      return
    }

    val tokenTask = try {
      FirebaseMessaging.getInstance().token
    } catch (_: IllegalStateException) {
      onResult(null, "fcm_unavailable")
      return
    }

    tokenTask.addOnCompleteListener { task ->
      val token = if (task.isSuccessful) task.result else null
      if (token.isNullOrBlank()) {
        onResult(null, "fcm_token_failed")
      } else {
        onResult(token, null)
      }
    }
  }

  companion object {
    // Both the tap activity and MainActivity access the handoff on the main thread.
    private var pendingRoute: String? = null

    fun queueRoute(envelope: String) {
      pendingRoute = envelope
    }

    fun takeRoute(): String? = pendingRoute.also { pendingRoute = null }
  }
}
