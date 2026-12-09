package tech.nosmo.work

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.webkit.JavaScriptReplyProxy
import org.json.JSONObject

internal class WorkDictation(private val activity: ComponentActivity) {
    private data class Session(val language: String, val reply: JavaScriptReplyProxy)
    private var session: Session? = null
    private var recognizer: SpeechRecognizer? = null
    private val main = Handler(Looper.getMainLooper())
    private val timeout = Runnable { finish("Dictation timed out. Try again.") }
    private val permission = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val current = session ?: return@registerForActivityResult
        if (granted) listen(current) else finish("Microphone permission was declined.")
    }

    fun receive(message: String?, reply: JavaScriptReplyProxy) {
        when (message) {
            "stop" -> {
                runCatching { recognizer?.stopListening() }.onFailure { finish("Dictation stopped.") }
                return
            }
            "cancel" -> {
                close()
                return
            }
        }
        val language = message?.takeIf { it == "en-GB" || it == "pl-PL" } ?: return
        if (session != null) return
        if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)) {
            reply.postMessage(JSONObject().put("error", "On-device speech recognition is unavailable. Use your keyboard or type the note.").toString())
            return
        }
        val current = Session(language, reply)
        session = current
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            listen(current)
        } else {
            runCatching { permission.launch(Manifest.permission.RECORD_AUDIO) }
                .onFailure { finish("Microphone permission is unavailable.") }
        }
    }

    private fun listen(current: Session) {
        if (Build.VERSION.SDK_INT < 31 || session !== current) return
        runCatching {
            val engine = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
            recognizer = engine
            engine.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) = Unit
                override fun onBeginningOfSpeech() = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = Unit
                override fun onPartialResults(partialResults: Bundle?) = Unit
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
                override fun onError(error: Int) {
                    if (session === current) finish("No text returned. Check the device's offline speech language, or type the note.")
                }
                override fun onResults(results: Bundle?) {
                    if (session !== current) return
                    val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
                    if (text.isEmpty()) finish("No speech was recognised.") else finish(text = text.take(4000))
                }
            })
            main.postDelayed(timeout, 30_000)
            engine.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, current.language)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1))
        }.onFailure { finish("On-device dictation could not start.") }
    }

    private fun finish(error: String? = null, text: String? = null) {
        val reply = session?.reply ?: return
        close()
        reply.postMessage(JSONObject().put("text", text).put("error", error).toString())
    }

    fun pause() {
        if (session != null) finish("Dictation paused when Worker left the screen.")
    }

    fun close() {
        session = null
        main.removeCallbacks(timeout)
        recognizer?.destroy()
        recognizer = null
    }
}
