package com.decentespresso.dcamp.prototype

import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.UUID
import org.json.JSONObject

private const val ENVELOPE_EXTRA = "dcamp_notification_envelope"
private val personIdPattern = Regex("[0-9]{1,128}")

private fun validatedRoute(value: String?): String? {
  if (value == null || value.length > 2048) return null
  return value.takeIf(::isNotificationRoute)?.removePrefix("#")
}

class FcmNotificationService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    FcmBridge.tokenChanged(applicationContext, token)
  }

  @android.annotation.SuppressLint("MissingPermission") // allowed() checks runtime and app permissions.
  override fun onMessageReceived(message: RemoteMessage) {
    if (message.notification != null) return
    val personId = message.data["person_id"]?.takeIf(personIdPattern::matches) ?: return
    val route = validatedRoute(message.data["route"]) ?: return
    val envelope = JSONObject()
      .put("person_id", personId)
      .put("route", route)
      .toString()
    if (envelope.length > 2048) return
    if (!AndroidNotificationPoll.allowed(this)) return
    AndroidNotificationPoll.createChannels(this)
    val channel = AndroidNotificationPoll.enabledChannel(this, message.data["kind"]) ?: return

    val tag = UUID.randomUUID().toString()
    val tap = Intent(this, FcmNotificationTapActivity::class.java)
      .setData(Uri.fromParts("dcamp-notification", tag, null))
      .putExtra(ENVELOPE_EXTRA, envelope)
    val pendingTap = PendingIntent.getActivity(
      this, 0, tap, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_ONE_SHOT
    )
    val notification = NotificationCompat.Builder(this, channel)
      .setSmallIcon(android.R.drawable.ic_dialog_info)
      .setContentTitle(getString(R.string.app_name))
      .setContentText(getString(R.string.fcm_notification_text))
      .setContentIntent(pendingTap)
      .setAutoCancel(true)
      .build()

    try {
      NotificationManagerCompat.from(this).notify(tag, 0, notification)
    } catch (_: SecurityException) {
      // Permission can be revoked after the initial check.
      pendingTap.cancel()
    }
  }
}

class FcmNotificationTapActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (savedInstanceState == null) {
      intent.getStringExtra(ENVELOPE_EXTRA)?.let { envelope ->
        FcmBridge.queueRoute(envelope)
        startActivity(Intent(this, MainActivity::class.java))
      }
    }
    finish()
  }
}
