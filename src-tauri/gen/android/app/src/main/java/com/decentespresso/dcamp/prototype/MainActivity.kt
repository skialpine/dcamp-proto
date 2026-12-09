package com.decentespresso.dcamp.prototype

import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import android.util.Log
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import kotlin.math.roundToInt

class MainActivity : TauriActivity() {
  private val fcmBridge = FcmBridge(this)
  private val sharedLinks = SharedLinkInbox()
  private var contentWebView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    if (savedInstanceState == null) sharedLinks.accept(intent)
    else sharedLinks.restore(savedInstanceState)
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    contentWebView = webView
    updateTextZoom(resources.configuration)
    sharedLinks.attach(webView)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    updateTextZoom(newConfig)
  }

  private fun updateTextZoom(config: Configuration) {
    contentWebView?.settings?.textZoom = (config.fontScale * 100).roundToInt()
  }

  override fun onResume() {
    super.onResume()
    sharedLinks.resume()
    deliverPushRoute()
  }

  override fun onPause() {
    sharedLinks.pause()
    super.onPause()
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    sharedLinks.save(outState)
  }

  override fun onDestroy() {
    contentWebView = null
    sharedLinks.detach()
    super.onDestroy()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    sharedLinks.accept(intent)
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
