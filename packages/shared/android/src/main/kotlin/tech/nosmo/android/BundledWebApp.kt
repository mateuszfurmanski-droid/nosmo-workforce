package tech.nosmo.android

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader

class BundledWebApp(context: Context, private val host: String) {
    val origin = "https://$host"
    val startUrl = "$origin/"
    private val assets = WebViewAssetLoader.AssetsPathHandler(context)
    private val contentPolicy = "default-src 'self'; script-src 'self' 'unsafe-inline'; " +
        "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; " +
        "font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob:; " +
        "object-src 'none'; base-uri 'none'; frame-src 'none'"

    fun owns(uri: Uri?): Boolean = uri?.scheme == "https" && uri.host == host &&
        uri.userInfo == null && (uri.port == -1 || uri.port == 443)

    fun isApi(uri: Uri): Boolean = uri.path.orEmpty().startsWith("/api/")

    fun intercept(request: WebResourceRequest): WebResourceResponse? {
        val uri = request.url
        if (!owns(uri)) return null
        if (isApi(uri)) {
            if (!host.endsWith(".invalid")) return null
            return response(503, "Service Unavailable", "application/json", """{"error":"Pilot backend is not configured"}""")
        }

        val path = uri.path.orEmpty().trimStart('/')
        if (request.method != "GET" || path.split('/').any { it == ".." || it == "." } ||
            path.contains('\\')
        ) return response(404, "Not Found", "text/plain", "Resource is unavailable.")

        val assetPath = path.ifEmpty { "index.html" }
        val asset = assets.handle("web/$assetPath")
        if (asset?.data == null) return response(404, "Not Found", "text/plain", "Resource is unavailable.")
        asset.responseHeaders = mapOf(
            "Content-Security-Policy" to contentPolicy,
            "X-Content-Type-Options" to "nosniff",
        )
        return asset
    }

    private fun response(status: Int, reason: String, mime: String, body: String) =
        WebResourceResponse(mime, "utf-8", status, reason, emptyMap(), body.byteInputStream())
}
