package com.decentespresso.dcamp.prototype

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal object LoginToken {
  private const val ALIAS = "dcamp.login"
  private const val IV_BYTES = 12
  private val store by lazy { KeyStore.getInstance("AndroidKeyStore").apply { load(null) } }
  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, ALIAS))
  private fun cipher() = Cipher.getInstance("AES/GCM/NoPadding")

  @Synchronized
  fun read(context: Context, remove: Boolean = false): String? {
    val file = file(context)
    try {
      val key = store.getKey(ALIAS, null) ?: return null
      val data = file.readFully()
      if (data.size < IV_BYTES + 16) return null
      return cipher().run {
        init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, data, 0, IV_BYTES))
        doFinal(data, IV_BYTES, data.size - IV_BYTES).decodeToString()
      }
    } catch (_: java.io.FileNotFoundException) {
      return null
    } catch (_: java.security.GeneralSecurityException) {
      return null
    } finally {
      if (remove) clear(context)
    }
  }

  @Synchronized
  fun isCurrent(context: Context, token: String, remove: Boolean): Boolean {
    if (read(context) != token) return false
    if (remove) clear(context)
    return true
  }

  @Synchronized
  fun clear(context: Context) {
    file(context).delete()
    store.deleteEntry(ALIAS)
  }

  @Synchronized
  fun save(context: Context, token: String) {
    val key = store.getKey(ALIAS, null) as? SecretKey
      ?: KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
        init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .build())
        generateKey()
      }
    val data = cipher().run {
      init(Cipher.ENCRYPT_MODE, key)
      check(iv.size == IV_BYTES)
      iv + doFinal(token.encodeToByteArray())
    }
    val file = file(context)
    val output = file.startWrite()
    try {
      output.write(data)
      file.finishWrite(output)
    } catch (e: Exception) {
      file.failWrite(output)
      throw e
    }
    // AtomicFile can log a failed rename without throwing.
    check(read(context) == token)
  }
}
