package com.decentespresso.dcamp.prototype

import android.animation.ValueAnimator
import android.content.Intent
import android.content.res.Configuration
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.View
import android.webkit.WebView
import androidx.activity.BackEventCompat
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import kotlin.math.roundToInt

class MainActivity : TauriActivity() {
  private val fcmBridge = FcmBridge(this)
  private val sharedLinks = SharedLinkInbox()
  private val login = DcampLogin(this)
  private val textPreferences by lazy { getSharedPreferences("dcamp_text_size", MODE_PRIVATE) }
  private var contentWebView: WebView? = null
  private val connectivity by lazy { getSystemService(ConnectivityManager::class.java) }
  private val networkCallback = object : ConnectivityManager.NetworkCallback() {
    override fun onAvailable(network: Network) = runOnUiThread { updateNetworkState() }
    override fun onLost(network: Network) = runOnUiThread { updateNetworkState() }
  }
  private val dcampBack = object : OnBackPressedCallback(true) {
    private var checking = false

    override fun handleOnBackProgressed(backEvent: BackEventCompat) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE ||
        !ValueAnimator.areAnimatorsEnabled()
      ) return
      val view = contentWebView ?: return
      val direction = if (backEvent.swipeEdge == BackEventCompat.EDGE_LEFT) 1 else -1
      view.translationX = direction * 24f * resources.displayMetrics.density * backEvent.progress
    }

    override fun handleOnBackCancelled() {
      contentWebView?.translationX = 0f
    }

    override fun handleOnBackPressed() {
      contentWebView?.translationX = 0f
      val view = contentWebView ?: return systemBack()
      if (checking) return
      checking = true
      view.evaluateJavascript(
        """!window.dispatchEvent(new Event("dcamp-android-back", { cancelable: true }))""",
      ) { handled ->
        checking = false
        if (contentWebView === view && handled != "true") systemBack()
      }
    }

    private fun systemBack() {
      isEnabled = false
      try {
        onBackPressedDispatcher.onBackPressed()
      } finally {
        isEnabled = true
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    if (savedInstanceState == null) sharedLinks.accept(intent)
    else sharedLinks.restore(savedInstanceState)
    super.onCreate(savedInstanceState)
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val safeArea = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
      )
      view.updatePadding(safeArea.left, safeArea.top, safeArea.right, safeArea.bottom)
      insets
    }
    ViewCompat.requestApplyInsets(content)
    connectivity.registerDefaultNetworkCallback(networkCallback)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    contentWebView = webView
    updateNetworkState()
    updateTextZoom(resources.configuration)
    login.attach(webView)
    sharedLinks.attach(webView)
    dcampBack.remove()
    onBackPressedDispatcher.addCallback(this, dcampBack)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    updateTextZoom(newConfig)
  }

  private fun updateNetworkState() {
    val view = contentWebView ?: return
    val capabilities = connectivity.activeNetwork?.let(connectivity::getNetworkCapabilities)
    view.setNetworkAvailable(capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true)
  }

  internal fun textSize(choice: String?): String? {
    if (choice != null) {
      if (choice != "system" && choice !in textZoomChoices) return null
      textPreferences.edit().putString("choice", choice).apply()
      updateTextZoom(resources.configuration)
    }
    return textPreferences.getString("choice", "system")
  }

  private fun updateTextZoom(config: Configuration) {
    val zoom = textZoomChoices[textSize(null)] ?: (config.fontScale * 100).roundToInt()
    contentWebView?.settings?.textZoom = zoom
  }

  override fun onStart() {
    super.onStart()
    AndroidNotificationPoll.foreground = true
  }

  override fun onStop() {
    AndroidNotificationPoll.foreground = false
    super.onStop()
  }

  override fun onRequestPermissionsResult(
    requestCode: Int,
    permissions: Array<String>,
    grantResults: IntArray,
  ) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == AndroidNotificationPoll.PERMISSION_REQUEST) {
      AndroidNotificationPoll.permissionChanged(this)
    }
  }

  override fun onResume() {
    super.onResume()
    AndroidNotificationPoll.resume(this)
    sharedLinks.resume()
    deliverPushRoute()
  }

  override fun onPause() {
    contentWebView?.translationX = 0f
    sharedLinks.pause()
    super.onPause()
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    sharedLinks.save(outState)
  }

  override fun onDestroy() {
    contentWebView = null
    connectivity.unregisterNetworkCallback(networkCallback)
    sharedLinks.detach()
    super.onDestroy()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    sharedLinks.accept(intent)
    deliverPushRoute()
  }

  private fun deliverPushRoute() {
    val envelope = FcmBridge.takeRoute() ?: AndroidNotificationPoll.takeRoute() ?: return
    try {
      nativeOnFcmRoute(envelope)
    } catch (_: UnsatisfiedLinkError) {
      Log.w("dcamp", "FCM route JNI handler is unavailable")
    }
  }

  fun startPush(): Boolean = fcmBridge.start(Companion::nativeOnFcmToken)

  companion object {
    private val textZoomChoices = mapOf(
      "small" to 88, "standard" to 100, "large" to 112,
      "extraLarge" to 135, "extraExtraLarge" to 165,
    )

    @JvmStatic
    private external fun nativeOnFcmRoute(route: String)

    @JvmStatic
    private external fun nativeOnFcmToken(token: String?, error: String?)
  }
}
