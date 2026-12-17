package com.orangefamily.photossync.auth

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class AuthController(
    private val api: OrangeFamilyAuthApi,
    private val sessionStore: SecureSessionStore,
) {
    var state by mutableStateOf<AuthState>(AuthState.Loading)
        private set

    fun restore(scope: CoroutineScope) {
        state = AuthState.Loading
        scope.launch {
            when (val result = withContext(Dispatchers.IO) { AndroidSessionRestorer.restore(api, sessionStore) }) {
                is AndroidSessionRestorer.Result.Active -> {
                    state = AuthState.Authenticated(result.user)
                }
                AndroidSessionRestorer.Result.SignedOut -> state = AuthState.LoggedOut()
                AndroidSessionRestorer.Result.Retry -> state = AuthState.RestorePending
            }
        }
    }

    fun login(scope: CoroutineScope, email: String, password: String, secondFactor: String?) {
        if (email.isBlank() || password.isBlank() || state is AuthState.LoggingIn) return
        state = AuthState.LoggingIn
        scope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching { api.login(email, password, secondFactor) }
                    .getOrElse { OrangeFamilyAuthApi.LoginResult.Failure(NETWORK_ERROR) }
            }
            when (result) {
                is OrangeFamilyAuthApi.LoginResult.Success -> {
                    val stored = withContext(Dispatchers.IO) {
                        runCatching {
                            sessionStore.save(result.sessionToken, api.baseUrl, result.refreshToken)
                            true
                        }.getOrDefault(false)
                    }
                    if (stored) {
                        state = AuthState.Authenticated(result.user)
                    } else {
                        withContext(Dispatchers.IO) {
                            runCatching { api.logout(result.sessionToken) }
                        }
                        clearSession(SESSION_STORAGE_ERROR)
                    }
                }
                is OrangeFamilyAuthApi.LoginResult.Failure -> {
                    state = AuthState.LoggedOut(result.message, result.secondFactorRequired)
                }
            }
        }
    }

    fun logout(scope: CoroutineScope) {
        if (state is AuthState.LoggingOut) return
        state = AuthState.LoggingOut
        scope.launch {
            val closed = withContext(Dispatchers.IO) {
                runCatching { AndroidSessionRestorer.logout(api, sessionStore) }.getOrDefault(false)
            }
            state = if (closed) AuthState.LoggedOut() else AuthState.LogoutPending
        }
    }

    private suspend fun clearSession(message: String? = null) {
        withContext(Dispatchers.IO) { sessionStore.clear() }
        state = AuthState.LoggedOut(message)
    }

    sealed interface AuthState {
        data object Loading : AuthState
        data object RestorePending : AuthState
        data object LogoutPending : AuthState
        data object LoggingIn : AuthState
        data object LoggingOut : AuthState
        data class LoggedOut(val error: String? = null, val secondFactorRequired: Boolean = false) : AuthState
        data class Authenticated(val user: AuthUser) : AuthState
    }

    private companion object {
        const val NETWORK_ERROR = "No se pudo conectar con OrangeFamily."
        const val SESSION_STORAGE_ERROR = "No se pudo proteger la sesión en este dispositivo."
    }
}
