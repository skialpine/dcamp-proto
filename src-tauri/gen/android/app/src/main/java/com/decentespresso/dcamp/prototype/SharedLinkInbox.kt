package com.decentespresso.dcamp.prototype

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import java.net.URI
import org.json.JSONObject

internal class SharedLinkInbox {
  private val pending = ArrayDeque<String>()
  private val handler = Handler(Looper.getMainLooper())
  private val retry = Runnable { deliver() }
  private var webView: WebView? = null
  private var resumed = false
  private var evaluating = false

  fun accept(intent: Intent) {
    if (intent.action != Intent.ACTION_SEND || intent.type != "text/plain") return
    if (pending.size >= MAX_PENDING) return

    val (text, title) = try {
      val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)
        ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.text
        ?: return
      if (text.length > MAX_TEXT_LENGTH) return
      val title = (intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT)
        ?: intent.getCharSequenceExtra(Intent.EXTRA_TITLE))
        ?.take(MAX_TITLE_LENGTH)?.toString()?.trim().orEmpty()
      text.toString().trim() to title
    } catch (_: RuntimeException) {
      // An exported activity may receive malformed extras from another app.
      return
    }

    val url = extractUrl(text) ?: return
    pending.addLast(JSONObject().put("url", url).put("title", title).toString())
    schedule()
  }

  fun restore(state: Bundle) {
    state.getStringArrayList(STATE_KEY)?.let(pending::addAll)
  }

  fun save(state: Bundle) {
    state.putStringArrayList(STATE_KEY, ArrayList(pending))
  }

  fun attach(view: WebView) {
    webView = view
    evaluating = false
    schedule()
  }

  fun resume() {
    resumed = true
    schedule()
  }

  fun pause() {
    resumed = false
    handler.removeCallbacks(retry)
  }

  fun detach() {
    pause()
    webView = null
  }

  private fun schedule(delayMillis: Long = 0) {
    handler.removeCallbacks(retry)
    if (resumed && webView != null && pending.isNotEmpty() && !evaluating) {
      handler.postDelayed(retry, delayMillis)
    }
  }

  private fun deliver() {
    val view = webView ?: return
    val payload = pending.firstOrNull() ?: return
    val page = parseUri(view.url.orEmpty())
    if (page == null || page.scheme != "https" || page.host !in DCAMP_HOSTS ||
      (page.port != -1 && page.port != 443) || !DCAMP_PATH.containsMatchIn(page.rawPath.orEmpty())
    ) {
      schedule(RETRY_MILLIS)
      return
    }

    val expectedOrigin = JSONObject.quote("https://${page.host}")
    val json = JSONObject.quote(payload)
      .replace("\u2028", "\\u2028")
      .replace("\u2029", "\\u2029")
    evaluating = true
    view.evaluateJavascript(
      """
      (() => {
        if (location.origin !== $expectedOrigin ||
            !/^\/(?:support\/)?dcamp(?:\/|$)/.test(location.pathname)) return false;
        // Keep subsequent shares queued while the current share dialog is open.
        if (document.hidden || !window.dcampApp?.state().me ||
            document.getElementById("dcamp-share-to-dm")?.open) return false;
        let ready = false;
        const acknowledge = () => { ready = true; };
        window.addEventListener("dcamp:share-inbox-ready", acknowledge, { once: true });
        window.dispatchEvent(new CustomEvent("dcamp:share-inbox-request-ready"));
        window.removeEventListener("dcamp:share-inbox-ready", acknowledge);
        if (!ready) return false;
        const detail = JSON.parse($json);
        try {
          const url = new URL(detail.url);
          if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return true;
          detail.url = url.href;
        } catch {
          return true;
        }
        window.dispatchEvent(new CustomEvent("dcamp:shared-link", { detail }));
        return true;
      })()
      """.trimIndent(),
    ) { result ->
      if (webView === view) {
        evaluating = false
        if (result == "true") pending.removeFirst()
        schedule(RETRY_MILLIS)
      }
    }
  }

  private companion object {
    const val STATE_KEY = "dcamp.sharedLinks"
    const val MAX_PENDING = 16
    const val MAX_TEXT_LENGTH = 8_192
    const val MAX_TITLE_LENGTH = 512
    const val RETRY_MILLIS = 500L
    val DCAMP_HOSTS = setOf(
      "decentespresso.com",
      "ar.decentespresso.com",
      "de.decentespresso.com",
      "es.decentespresso.com",
      "fr.decentespresso.com",
      "kr.decentespresso.com",
      "zh-hans.decentespresso.com",
      "zh-hant.decentespresso.com",
    )
    val DCAMP_PATH = Regex("^/(?:support/)?dcamp(?:/|$)")
    val WEB_URL = Regex("""\bhttps?://[^\s<>"\u201c\u201d]+""", RegexOption.IGNORE_CASE)

    fun parseUri(value: String): URI? = try {
      URI(value)
    } catch (_: java.net.URISyntaxException) {
      null
    }

    fun extractUrl(text: String): String? = WEB_URL.findAll(text).firstNotNullOfOrNull { match ->
      var candidate = match.value
      if (candidate != text) {
        candidate = candidate.trimEnd('.', ',', ';', '!', '?', '\'')
        while (candidate.endsWith(')') && candidate.count { it == ')' } > candidate.count { it == '(' }) {
          candidate = candidate.dropLast(1)
        }
      }
      val authority = parseUri(candidate)?.rawAuthority
      candidate.takeIf { !authority.isNullOrEmpty() && '@' !in authority }
    }
  }
}
