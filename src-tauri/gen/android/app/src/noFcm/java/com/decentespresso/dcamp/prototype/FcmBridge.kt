package com.decentespresso.dcamp.prototype

@Suppress("UNUSED_PARAMETER")
internal class FcmBridge(activity: MainActivity) {
  fun start(onResult: (token: String?, error: String?) -> Unit): Boolean = false

  companion object {
    fun takeRoute(): String? = null
  }
}
