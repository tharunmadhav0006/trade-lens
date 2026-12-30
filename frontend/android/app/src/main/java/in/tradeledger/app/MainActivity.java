package in.tradeledger.app;

import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.parseColor("#121212"));
        getWindow().setNavigationBarColor(Color.parseColor("#121212"));

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        View root = findViewById(android.R.id.content);
        if (root != null) {
            root.setBackgroundColor(Color.parseColor("#121212"));
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
                Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) {
                    moveTaskToBack(true);
                    return;
                }
                WebView wv = getBridge().getWebView();
                wv.evaluateJavascript(
                    "(function(){return window.__tlHandleBack ? window.__tlHandleBack() : 'exit';})();",
                    result -> {
                        if (result == null || !result.contains("handled")) {
                            moveTaskToBack(true);
                        }
                    }
                );
            }
        });

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new BiometricBridge(), "TradeLensBiometric");
        }

        handleIncomingFileIntent(getIntent());
    }

    private class BiometricBridge {
        @JavascriptInterface
        public boolean isAvailable() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    BiometricManager bm = getSystemService(BiometricManager.class);
                    if (bm == null) return false;
                    int res = bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.BIOMETRIC_WEAK);
                    return res == BiometricManager.BIOMETRIC_SUCCESS;
                }
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void authenticate(final String title, final String subtitle) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
                    sendBiometricResult(false, "Biometric unlock requires Android 9 or newer.");
                    return;
                }
                try {
                    CancellationSignal signal = new CancellationSignal();
                    BiometricPrompt.Builder builder = new BiometricPrompt.Builder(MainActivity.this)
                        .setTitle(title != null && !title.isEmpty() ? title : "Unlock Trade Lens")
                        .setSubtitle(subtitle != null && !subtitle.isEmpty() ? subtitle : "Verify with fingerprint or face")
                        .setNegativeButton("Use PIN", ContextCompat.getMainExecutor(MainActivity.this),
                            (dialog, which) -> sendBiometricResult(false, "use_pin"));

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        builder.setAllowedAuthenticators(
                            BiometricManager.Authenticators.BIOMETRIC_STRONG |
                            BiometricManager.Authenticators.BIOMETRIC_WEAK
                        );
                    }

                    builder.build().authenticate(signal, ContextCompat.getMainExecutor(MainActivity.this),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                sendBiometricResult(true, "ok");
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, CharSequence errString) {
                                sendBiometricResult(false, errString != null ? errString.toString() : "cancelled");
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                // Keep prompt open for retry
                            }
                        });
                } catch (Exception e) {
                    sendBiometricResult(false, e.getMessage() != null ? e.getMessage() : "unavailable");
                }
            });
        }
    }

    private void sendBiometricResult(boolean ok, String message) {
        String qMsg = JSONObject.quote(message != null ? message : "");
        String js = "if(window.__tlOnBiometricResult){window.__tlOnBiometricResult(" + (ok ? "true" : "false") + "," + qMsg + ");}";
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingFileIntent(intent);
    }

    private void handleIncomingFileIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        Uri uri = null;

        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            uri = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        }

        if (uri == null) return;
        final Uri fileUri = uri;

        new Thread(() -> {
            try {
                String fileName = resolveFileName(fileUri);
                String mime = getContentResolver().getType(fileUri);
                if (mime == null) mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

                InputStream in = getContentResolver().openInputStream(fileUri);
                if (in == null) return;
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                in.close();

                String b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                String qName = JSONObject.quote(fileName);
                String qMime = JSONObject.quote(mime);
                String qB64 = JSONObject.quote(b64);

                final String js =
                    "(function(){" +
                    "var payload={fileName:" + qName + ",base64:" + qB64 + ",mimeType:" + qMime + "};" +
                    "if(window.__tlReceiveSharedFile){window.__tlReceiveSharedFile(payload.fileName,payload.base64,payload.mimeType);}" +
                    "else{window.__tlPendingSharedFile=payload;}" +
                    "})();";

                runOnUiThread(() -> {
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        WebView wv = getBridge().getWebView();
                        wv.postDelayed(() -> wv.evaluateJavascript(js, null), 600);
                    }
                });
            } catch (Exception ignored) {
                // Ignore unreadable external URI safely
            }
        }).start();
    }

    private String resolveFileName(Uri uri) {
        String name = "groww_report.xlsx";
        try (Cursor c = getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String found = c.getString(idx);
                    if (found != null && !found.trim().isEmpty()) name = found;
                }
            }
        } catch (Exception ignored) {}
        return name;
    }
}
