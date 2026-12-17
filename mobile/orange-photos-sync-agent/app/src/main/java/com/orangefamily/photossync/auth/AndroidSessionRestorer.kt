package com.orangefamily.photossync.auth

import android.util.Base64
import java.io.IOException
import java.security.SecureRandom

object AndroidSessionRestorer {
    private val random = SecureRandom()

    @Synchronized
    fun logout(api: OrangeFamilyAuthApi, store: SecureSessionStore): Boolean {
        val saved = store.loadCredentials(api.baseUrl) ?: return true
        val keys = listOfNotNull(saved.refreshToken, saved.pending)
        val closed = if (keys.isEmpty()) api.logout(saved.sessionToken) else keys.all(api::logoutAndroid)
        if (closed) store.clear()
        return closed
    }

    @Synchronized
    fun restore(api: OrangeFamilyAuthApi, store: SecureSessionStore): Result {
        val saved = store.loadCredentials(api.baseUrl) ?: return Result.SignedOut
        val result = try {
            val initial = api.currentUser(saved.sessionToken)
            when {
                initial is OrangeFamilyAuthApi.CurrentUserResult.Success && saved.refreshToken != null ->
                    Result.Active(initial.user, saved.sessionToken)
                initial is OrangeFamilyAuthApi.CurrentUserResult.Success -> {
                    val next = saved.pending ?: newKey()
                    store.save(saved.sessionToken, api.baseUrl, pending = next)
                    when (api.exchange(saved.sessionToken, next)) {
                        is OrangeFamilyAuthApi.CredentialResult.Success -> {
                            store.save(saved.sessionToken, api.baseUrl, next)
                            Result.Active(initial.user, saved.sessionToken)
                        }
                        OrangeFamilyAuthApi.CredentialResult.Unauthorized -> Result.SignedOut
                        OrangeFamilyAuthApi.CredentialResult.Retry -> Result.Retry
                    }
                }
                initial is OrangeFamilyAuthApi.CurrentUserResult.Unauthorized && (saved.refreshToken != null || saved.pending != null) -> {
                    val current = saved.refreshToken ?: requireNotNull(saved.pending)
                    val next = if (saved.refreshToken == null) newKey() else saved.pending ?: newKey()
                    store.save(saved.sessionToken, api.baseUrl, current, next)
                    when (val renewed = api.renew(current, next)) {
                        is OrangeFamilyAuthApi.CredentialResult.Success -> {
                            store.save(renewed.token, api.baseUrl, next)
                            when (val user = api.currentUser(renewed.token)) {
                                is OrangeFamilyAuthApi.CurrentUserResult.Success -> Result.Active(user.user, renewed.token)
                                OrangeFamilyAuthApi.CurrentUserResult.Unauthorized -> Result.SignedOut
                                is OrangeFamilyAuthApi.CurrentUserResult.Failure -> Result.Retry
                            }
                        }
                        OrangeFamilyAuthApi.CredentialResult.Unauthorized -> Result.SignedOut
                        OrangeFamilyAuthApi.CredentialResult.Retry -> Result.Retry
                    }
                }
                initial is OrangeFamilyAuthApi.CurrentUserResult.Unauthorized -> Result.SignedOut
                else -> Result.Retry
            }
        } catch (_: IOException) {
            Result.Retry
        } catch (_: IllegalStateException) {
            Result.Retry
        }
        if (result == Result.SignedOut) store.clear()
        return result
    }

    private fun newKey(): String = ByteArray(32).also(random::nextBytes).let {
        Base64.encodeToString(it, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
    }

    sealed interface Result {
        data class Active(val user: AuthUser, val token: String) : Result
        data object SignedOut : Result
        data object Retry : Result
    }
}
