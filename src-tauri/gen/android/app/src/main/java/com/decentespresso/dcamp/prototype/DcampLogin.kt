package com.decentespresso.dcamp.prototype

import android.net.Uri
import android.util.Base64
import android.webkit.WebView
import androidx.browser.auth.AuthTabIntent
import androidx.browser.customtabs.CustomTabsClient
import androidx.lifecycle.lifecycleScope
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.FormBody
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okio.BufferedSink
import org.json.JSONObject

private const val SITE = "https://decentespresso.com"
private const val API_PATH = "/support/dcamp/api.adp"
private const val CLIENT = "dcamp-ios"
private const val REDIRECT = "dcamp://auth"
private val multipartType = Regex("""multipart/form-data; boundary=[A-Za-z0-9._-]{1,70}""")
private val http = OkHttpClient.Builder()
  .followRedirects(false)
  .followSslRedirects(false)
  .retryOnConnectionFailure(false)
  .callTimeout(60, TimeUnit.SECONDS)
  .build()

private class Failure(val reason: String) : Exception()
private fun JSONObject.positiveId(key: String): Long? = when (val value = opt(key)) {
  is Int -> value.toLong().takeIf { it > 0 }
  is Long -> value.takeIf { it > 0 }
  else -> null
}

private fun base64Url(bytes: ByteArray) =
  Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

internal class DcampLogin(private val activity: MainActivity) {
  private var pending: CompletableDeferred<Uri?>? = null
  private val launcher = AuthTabIntent.registerActivityResultLauncher(activity) { result ->
    pending?.complete(result.resultUri.takeIf { result.resultCode == AuthTabIntent.RESULT_OK })
  }

  fun attach(view: WebView) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
    WebViewCompat.addWebMessageListener(view, "dcampLoginAndroid", DCAMP_ORIGINS) {
        webView, message, origin, mainFrame, proxy ->
      val pageOrigin = "https://${origin.host}"
      if (!mainFrame || origin.scheme != "https" || origin.host !in DCAMP_HOSTS ||
        origin.port !in listOf(-1, 443) || webView.url?.startsWith("$pageOrigin/dcamp/") != true ||
        message.type != WebMessageCompat.TYPE_STRING) return@addWebMessageListener

      val data = message.data ?: return@addWebMessageListener
      activity.lifecycleScope.launch {
        val envelope = withContext(Dispatchers.Default) {
          runCatching { JSONObject(data) }.getOrNull()
        } ?: return@launch
        if (webView.url?.startsWith("$pageOrigin/dcamp/") != true) return@launch
        val id = envelope.positiveId("id") ?: return@launch
        fun send(message: JSONObject) {
          if (webView.url?.startsWith("$pageOrigin/dcamp/") == true) proxy.postMessage(message.put("id", id).toString())
        }
        val input = envelope.opt("message")
        val reply = JSONObject().put("result", JSONObject.NULL)
        try {
          val result = when {
            input == "hasSession" -> withContext(Dispatchers.IO) { LoginToken.read(activity) != null }
            input == "login" -> login()
            input == "forget" -> withContext(Dispatchers.IO) {
              LoginToken.clear(activity)
              true
            }
            input is JSONObject -> withContext(Dispatchers.IO) {
              request(input, pageOrigin) { loaded, total ->
                launch(Dispatchers.Main) {
                  send(JSONObject().put("loaded", loaded).put("total", total))
                }
              }
            }
            else -> throw Failure("Invalid request")
          }
          reply.put("result", result)
        } catch (e: CancellationException) {
          throw e
        } catch (e: Exception) {
          val fallback = if (input == "login") "Sign-in failed" else "Request failed"
          reply.put("error", (e as? Failure)?.reason ?: fallback)
        }
        send(reply)
      }
    }
  }

  private suspend fun login(): Boolean {
    if (pending != null) throw Failure("Sign-in unavailable")
    // A regular Custom Tab would send dcamp://auth to the original app.
    val browser = CustomTabsClient.getPackageName(activity, emptyList()) ?: return false
    if (!CustomTabsClient.isAuthTabSupported(activity, browser)) return false
    val callback = CompletableDeferred<Uri?>()
    pending = callback
    try {
      val verifier = base64Url(ByteArray(32).also { SecureRandom().nextBytes(it) })
      val state = UUID.randomUUID().toString()
      val challenge = MessageDigest.getInstance("SHA-256").digest(verifier.encodeToByteArray())
      val url = Uri.parse("$SITE/support/oauth2/authorize").buildUpon()
        .appendQueryParameter("client_id", CLIENT)
        .appendQueryParameter("redirect_uri", REDIRECT)
        .appendQueryParameter("response_type", "code")
        .appendQueryParameter("state", state)
        .appendQueryParameter("code_challenge_method", "S256")
        .appendQueryParameter("code_challenge", base64Url(challenge))
        .build()
      // Receive the redirect only through the browser result, without exporting a scheme handler.
      val tab = AuthTabIntent.Builder().build()
      tab.intent.setPackage(browser)
      tab.launch(launcher, url, "dcamp")
      val uri = callback.await() ?: return false
      if (uri.toString().substringBefore('?') != REDIRECT || uri.fragment != null) {
        throw Failure("Invalid callback")
      }
      // Decode names before checking uniqueness, including percent-encoded duplicates.
      val fields = uri.encodedQuery.orEmpty().split('&').groupBy(
        { Uri.decode(it.substringBefore('=')) },
        { Uri.decode(it.substringAfter('=', "")) },
      )
      val code = fields["code"]?.singleOrNull()
      if (fields["state"] != listOf(state) || code.isNullOrBlank() || "error" in fields) {
        throw Failure("Invalid callback")
      }

      return withContext(Dispatchers.IO) {
        val body = FormBody.Builder()
          .add("client_id", CLIENT).add("redirect_uri", REDIRECT)
          .add("code", code).add("code_verifier", verifier)
          .add("grant_type", "authorization_code").add("device_id", UUID.randomUUID().toString())
          .build()
        val request = Request.Builder().url("$SITE/support/oauth2/token").post(body).build()
        http.newCall(request).execute().use { response ->
          check(response.code == 200)
          val token = JSONObject(response.body!!.string()).get("access_token")
          check(token is String && token.isNotBlank() && token.all { it in '!'..'~' })
          LoginToken.save(activity, token)
          true
        }
      }
    } finally {
      pending = null
    }
  }

  private fun request(input: JSONObject, pageOrigin: String, progress: (Int, Int) -> Unit): JSONObject {
    val query = input.opt("query") as? String ?: throw Failure("Invalid request")
    if (Regex("""[?#\p{Cntrl}]|%(?![0-9a-fA-F]{2})""").containsMatchIn(query)) throw Failure("Invalid query")
    val body = requestBody(input, query, progress)
    val logout = query == "action=auth_logout" && body != null
    val token = LoginToken.read(activity, remove = logout) ?: throw Failure("Signed out")
    val request = Request.Builder().header("Authorization", "Bearer $token")
    if (logout) {
      val revoke = FormBody.Builder().add("action", "token_revoke").add("client", "native").build()
      request.url(SITE + API_PATH).post(revoke)
    } else {
      request.url((pageOrigin + API_PATH).toHttpUrl().newBuilder().encodedQuery(query.ifEmpty { null }).build())
      if (body != null) request.post(body)
    }
    val call = http.newCall(request.build())
    if (query == "action=push_register" || query == "action=push_unregister") call.timeout().timeout(4, TimeUnit.SECONDS)
    if (logout) call.timeout().timeout(5, TimeUnit.SECONDS)
    return call.execute().use { response ->
      val text = if (response.code == 401) "" else response.body!!.bytes().decodeToString(throwOnInvalidSequence = true)
      if (text.contains(token)) throw Failure("Invalid response")
      if (!logout && !LoginToken.isCurrent(activity, token, remove = response.code == 401)) {
        throw Failure("Invalid response")
      }
      JSONObject().put("status", response.code).put("text", text)
    }
  }

  private fun requestBody(input: JSONObject, query: String, progress: (Int, Int) -> Unit): RequestBody? {
    if (input.has("multipart") || input.has("contentType") || input.has("uploadId")) {
      if (input.positiveId("uploadId") == null) throw Failure("Invalid upload")
      val data = input.opt("multipart") as? String ?: throw Failure("Invalid upload")
      val type = input.opt("contentType") as? String ?: throw Failure("Invalid upload")
      if (query.isNotEmpty() || input.has("body") || !multipartType.matches(type)) throw Failure("Invalid upload")
      return singleUseBody(Base64.decode(data, Base64.NO_WRAP), type, progress)
    }
    if (!input.has("body")) return null
    val body = input.opt("body") as? String ?: throw Failure("Invalid request")
    return singleUseBody(body.encodeToByteArray(), "application/x-www-form-urlencoded", null)
  }

  // OkHttp can otherwise replay a send on 503 with Retry-After: 0.
  private fun singleUseBody(bytes: ByteArray, type: String, progress: ((Int, Int) -> Unit)?) =
      object : RequestBody() {
        override fun isOneShot() = true
        override fun contentType() = type.toMediaType()
        override fun contentLength() = bytes.size.toLong()
        override fun writeTo(sink: BufferedSink) {
          var loaded = 0
          while (loaded < bytes.size) {
            val count = minOf(64 * 1024, bytes.size - loaded)
            sink.write(bytes, loaded, count)
            loaded += count
            progress?.invoke(loaded, bytes.size)
          }
        }
      }
}
