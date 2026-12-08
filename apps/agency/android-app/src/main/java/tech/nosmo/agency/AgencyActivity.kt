package tech.nosmo.agency

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import tech.nosmo.android.BundledWebApp

class AgencyActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private val offlineHost = "agency.android.nosmo.invalid"
    private var pendingFiles: ValueCallback<Array<Uri>>? = null
    private val files = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val selected = result.data?.let { data ->
            data.clipData?.let { clip -> List(clip.itemCount) { clip.getItemAt(it).uri } }
                ?: listOfNotNull(data.data)
        }
        pendingFiles?.onReceiveValue(
            selected?.takeIf { result.resultCode == RESULT_OK }
                ?.filter { it.scheme == "content" }?.toTypedArray()?.takeIf { it.isNotEmpty() },
        )
        pendingFiles = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = BundledWebApp(this, offlineHost)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(15, 30, 25))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = true
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    app.intercept(request)

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (app.owns(request.url)) return false
                    if (request.isForMainFrame && request.hasGesture() &&
                        request.url.scheme in setOf("https", "http", "mailto", "sms", "tel")
                    ) {
                        runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                    }
                    return true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView,
                    callback: ValueCallback<Array<Uri>>,
                    params: FileChooserParams,
                ): Boolean {
                    if (!app.owns(webView.url?.let(Uri::parse)) || pendingFiles != null) {
                        callback.onReceiveValue(null)
                        return true
                    }
                    pendingFiles = callback
                    runCatching { files.launch(params.createIntent()) }.onFailure {
                        pendingFiles = null
                        callback.onReceiveValue(null)
                    }
                    return true
                }
            }
        }
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            if (!BuildConfig.AGENCY_WEB_HOST.endsWith(".invalid")) {
                addView(Button(this@AgencyActivity).apply {
                    setText(R.string.open_agency_pilot)
                    setOnClickListener {
                        val portal = Uri.parse("https://${BuildConfig.AGENCY_WEB_HOST}/api/pilot")
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, portal))
                        } catch (_: ActivityNotFoundException) {
                            Toast.makeText(this@AgencyActivity, R.string.browser_unavailable, Toast.LENGTH_LONG).show()
                        }
                    }
                })
            }
            addView(webView, LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f,
            ))
        }
        ViewCompat.setOnApplyWindowInsetsListener(container) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(container)
        ViewCompat.requestApplyInsets(container)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
        webView.loadUrl(app.startUrl)
    }

    override fun onDestroy() {
        pendingFiles?.onReceiveValue(null)
        pendingFiles = null
        webView.destroy()
        super.onDestroy()
    }
}
