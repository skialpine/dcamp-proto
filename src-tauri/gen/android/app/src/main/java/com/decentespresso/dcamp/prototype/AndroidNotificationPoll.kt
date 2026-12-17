package com.decentespresso.dcamp.prototype

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.webkit.CookieManager
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.io.IOException
import java.net.URL
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection

internal object AndroidNotificationPoll {
  const val PERMISSION_REQUEST = 7294
  private const val WORK = "dcamp_notification_poll"
  private const val PREFERENCES = "dcamp_notification_poll"
  private const val DMS = "dcamp_dm"
  private const val MENTIONS = "dcamp_mentions"
  private const val REPLIES = "dcamp_replies"
  private const val ACTIVITY = "dcamp_activity"
  private const val TAG = "dcamp.poll."
  private const val ACTIVITY_ROUTE = "/activity"
  private const val MEMBER = "member"
  private const val ORIGIN = "origin"
  private const val GENERATION = "generation"
  private const val DELIVERED = "delivered"
  private val validMember = Regex("[0-9]{1,20}")
  private val origins = DCAMP_HOSTS.map { "https://$it" }.toSet()
  @Volatile var foreground = false
  private var requestingPermission = false
  private var scheduling = false
  private var scheduleFailed = false
  private var pendingRoute: String? = null

  data class Subscription(val member: String, val origin: String, val generation: Long)

  private fun preferences(context: Context) =
    context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  @Synchronized
  fun subscription(context: Context): Subscription? {
    if (BuildConfig.DCAMP_FCM) return null
    val state = preferences(context)
    val member = state.getString(MEMBER, null)?.takeIf(validMember::matches) ?: return null
    val origin = state.getString(ORIGIN, null)?.takeIf(origins::contains) ?: return null
    return Subscription(member, origin, state.getLong(GENERATION, 0))
  }

  @Synchronized
  fun previousOptIn(context: Context, member: String): Boolean? {
    val state = preferences(context)
    if (!state.contains(GENERATION)) return null
    return state.getString(MEMBER, null) == member
  }

  @Synchronized
  fun configure(activity: Activity, member: String?, origin: String, ask: Boolean) {
    require(member == null || validMember.matches(member))
    require(origin in origins)
    if (BuildConfig.DCAMP_FCM) return

    val previous = subscription(activity)
    val next = member?.takeIf { ask || it == previous?.member }
    val state = preferences(activity)
    if (next != previous?.member || (next != null && origin != previous?.origin)) {
      val edit = state.edit().putLong(GENERATION, state.getLong(GENERATION, 0) + 1)
      if (next == null) edit.remove(MEMBER).remove(ORIGIN)
      else edit.putString(MEMBER, next).putString(ORIGIN, origin)
      if (next != previous?.member) {
        edit.remove(DELIVERED)
        pendingRoute = null
        stop(activity)
      }
      edit.apply()
      scheduling = false
      scheduleFailed = false
    }
    if (next == null) return

    createChannels(activity)
    if (ask && Build.VERSION.SDK_INT >= 33 && !hasRuntimePermission(activity)) {
      if (!requestingPermission) {
        requestingPermission = true
        ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), PERMISSION_REQUEST)
      }
    } else if (allowed(activity)) {
      schedule(activity)
    }
  }

  @Synchronized
  fun permissionChanged(context: Context) {
    requestingPermission = false
    resume(context)
  }

  @Synchronized
  fun resume(context: Context) {
    if (BuildConfig.DCAMP_FCM) {
      if (preferences(context).contains(MEMBER)) stop(context)
    } else if (subscription(context) != null && allowed(context)) {
      schedule(context)
    }
  }

  @Synchronized
  fun status(context: Context): Int = when {
    subscription(context) == null -> 0
    requestingPermission || scheduling -> 1
    !allowed(context) -> 3
    scheduleFailed -> 4
    else -> 2
  }

  private fun hasRuntimePermission(context: Context) = Build.VERSION.SDK_INT < 33 ||
    ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
    PackageManager.PERMISSION_GRANTED

  fun allowed(context: Context): Boolean =
    hasRuntimePermission(context) && NotificationManagerCompat.from(context).areNotificationsEnabled()

  fun enabledChannel(context: Context, kind: String?): String? {
    val channel = when (kind) {
      "dm" -> DMS
      "mention" -> MENTIONS
      "comment_own", "comment_followed" -> REPLIES
      else -> ACTIVITY
    }
    if (Build.VERSION.SDK_INT >= 26 &&
      context.getSystemService(NotificationManager::class.java).getNotificationChannel(channel)?.importance ==
        NotificationManager.IMPORTANCE_NONE
    ) return null
    return channel
  }

  fun createChannels(context: Context) {
    if (Build.VERSION.SDK_INT >= 26) {
      val names = listOf(
        DMS to R.string.notification_poll_dm,
        MENTIONS to R.string.notification_poll_mentions,
        REPLIES to R.string.notification_poll_replies,
        ACTIVITY to R.string.notification_poll_channel,
      )
      context.getSystemService(NotificationManager::class.java).createNotificationChannels(
        names.map { (id, name) -> NotificationChannel(id, context.getString(name), NotificationManager.IMPORTANCE_DEFAULT) },
      )
    }
  }

  @Synchronized
  fun deliveredIds(context: Context, member: String): List<String> {
    if (subscription(context)?.member != member) return emptyList()
    val delivered = JSONObject(preferences(context).getString(DELIVERED, "{}") ?: "{}")
    val cutoff = System.currentTimeMillis() / 1000 - TimeUnit.DAYS.toSeconds(1)
    return delivered.keys().asSequence().filter { delivered.optLong(it) >= cutoff }.toList()
  }

  private fun schedule(context: Context) {
    if (scheduling) return
    val app = context.applicationContext
    val started = subscription(app) ?: return
    scheduling = true
    scheduleFailed = false
    val request = PeriodicWorkRequest.Builder(DcampNotificationPollWorker::class.java, 15, TimeUnit.MINUTES)
      .setInitialDelay(15, TimeUnit.MINUTES)
      .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
      .build()
    val future = WorkManager.getInstance(app)
      .enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request).result
    future.addListener({
      synchronized(this) {
        if (subscription(app) == started) {
          scheduleFailed = runCatching { future.get() }.isFailure
          scheduling = false
        }
      }
    }, ContextCompat.getMainExecutor(app))
  }

  private fun stop(context: Context) {
    WorkManager.getInstance(context).cancelUniqueWork(WORK)
    val manager = context.getSystemService(NotificationManager::class.java)
    manager.activeNotifications.filter { it.tag?.startsWith(TAG) == true }
      .forEach { manager.cancel(it.tag, it.id) }
  }

  @Synchronized
  @SuppressLint("MissingPermission") // allowed() checks runtime and app permissions.
  fun deliver(context: Context, started: Subscription, items: org.json.JSONArray) {
    if (foreground || subscription(context) != started || !allowed(context)) return
    val state = preferences(context)
    val delivered = JSONObject(state.getString(DELIVERED, "{}") ?: "{}")
    val cutoff = System.currentTimeMillis() / 1000 - TimeUnit.DAYS.toSeconds(1)
    delivered.keys().asSequence().filter { delivered.optLong(it) < cutoff }.toList()
      .forEach { delivered.remove(it) }
    createChannels(context)
    val manager = NotificationManagerCompat.from(context)
    for (index in 0 until items.length()) {
      val item = items.optJSONObject(index) ?: continue
      val id = item.optString("id").takeIf(validMember::matches) ?: continue
      val created = item.optLong("created_at")
      if (created < cutoff || delivered.has(id)) continue
      val route = item.optString("route").takeIf { it.length <= 512 && isNotificationRoute(it) }
        ?: ACTIVITY_ROUTE
      val channel = enabledChannel(context, item.optString("kind")) ?: continue
      val tag = "$TAG${started.member}.$id"
      val tap = Intent(context, DcampNotificationPollTapActivity::class.java)
        .setAction(tag)
        .putExtra(MEMBER, started.member)
        .putExtra("route", route)
      val pending = PendingIntent.getActivity(context, 0, tap, PendingIntent.FLAG_IMMUTABLE)
      val notification = NotificationCompat.Builder(context, channel)
        .setSmallIcon(R.drawable.ic_notification_poll)
        .setContentTitle(context.getString(R.string.app_name))
        .setContentText(context.getString(R.string.notification_poll_body))
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setContentIntent(pending)
        .setAutoCancel(true)
        .build()
      try {
        manager.notify(tag, 0, notification)
      } catch (_: SecurityException) {
        break
      }
      delivered.put(id, created)
    }
    state.edit().putString(DELIVERED, delivered.toString()).apply()
  }

  @Synchronized
  fun acceptTap(context: Context, intent: Intent): Boolean {
    val member = intent.getStringExtra(MEMBER) ?: return false
    val route = intent.getStringExtra("route") ?: return false
    if (subscription(context)?.member != member || route.length > 512 || !isNotificationRoute(route)) {
      return false
    }
    pendingRoute = JSONObject().put("person_id", member).put("route", route).toString()
    return true
  }

  @Synchronized
  fun takeRoute(): String? = pendingRoute.also { pendingRoute = null }
}

class DcampNotificationPollWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
  override fun doWork(): Result {
    val context = applicationContext
    val started = AndroidNotificationPoll.subscription(context) ?: return Result.success()
    if (AndroidNotificationPoll.foreground || !AndroidNotificationPoll.allowed(context)) return Result.success()
    val api = "${started.origin}/support/dcamp/api.adp"
    return try {
      val token = if (started.origin == "https://decentespresso.com") LoginToken.read(context) else null
      val auth = if (token != null) "Authorization" to "Bearer $token" else {
        val cookie = CookieManager.getInstance().getCookie(api)?.takeIf(String::isNotBlank)
          ?: return Result.success()
        "Cookie" to cookie
      }
      val bootstrap = read(api, "bootstrap", auth)
      if (bootstrap?.optJSONObject("me")?.optString("id") != started.member ||
          isStopped || AndroidNotificationPoll.foreground ||
          AndroidNotificationPoll.subscription(context) != started) {
        return Result.success()
      }
      val items = read(api, "notif_poll", auth)?.optJSONArray("items")
      if (items != null && !isStopped) AndroidNotificationPoll.deliver(context, started, items)
      Result.success()
    } catch (_: IOException) {
      Result.success() // The next periodic check will retry.
    } catch (_: org.json.JSONException) {
      Result.success()
    }
  }

  private fun read(api: String, action: String, auth: Pair<String, String>): JSONObject? {
    val connection = URL("$api?action=$action").openConnection() as HttpsURLConnection
    try {
      connection.instanceFollowRedirects = false
      connection.useCaches = false
      connection.connectTimeout = 8000
      connection.readTimeout = 8000
      connection.setRequestProperty(auth.first, auth.second)
      connection.setRequestProperty("Accept", "application/json")
      if (connection.responseCode != 200) return null
      val body = connection.inputStream.bufferedReader(Charsets.UTF_8).use { reader ->
        val buffer = CharArray(4096)
        val result = StringBuilder()
        while (result.length <= 1024 * 1024 && !isStopped) {
          val read = reader.read(buffer)
          if (read < 0) return@use result.toString()
          result.append(buffer, 0, read)
        }
        return null
      }
      return JSONObject(body).takeUnless { it.opt("ok") == false }
    } finally {
      connection.disconnect()
    }
  }
}

class DcampNotificationPollTapActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (AndroidNotificationPoll.acceptTap(this, intent)) {
      startActivity(Intent(this, MainActivity::class.java))
    }
    finish()
  }
}
