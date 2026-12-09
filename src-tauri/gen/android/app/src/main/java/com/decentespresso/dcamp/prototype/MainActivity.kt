package com.decentespresso.dcamp.prototype

import android.content.Intent
import android.os.Bundle
import android.util.Log
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  private val fcmBridge = FcmBridge(this)

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onResume() {
    super.onResume()
    deliverPushRoute()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    deliverPushRoute()
  }

  private fun deliverPushRoute() {
    val envelope = FcmBridge.takeRoute() ?: return
    try {
      nativeOnFcmRoute(envelope)
    } catch (_: UnsatisfiedLinkError) {
      Log.w("dcamp", "FCM route JNI handler is unavailable")
    }
  }

  fun startPush(): Boolean = fcmBridge.start(::nativeOnFcmToken)

  companion object {
    @JvmStatic
    private external fun nativeOnFcmRoute(route: String)

    @JvmStatic
    private external fun nativeOnFcmToken(token: String?, error: String?)
  }
}
