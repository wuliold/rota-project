package com.jiqun.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
  private static final String SHARECODE = "3JKFHPMDFJ";
  private static final String BASE_URL = "https://rota-group-chat.app.workbuddy.host";
  private static final String HOME_URL = BASE_URL + "/?sharecode=" + SHARECODE;
  private static final String HOME_HOST = "rota-group-chat.app.workbuddy.host";
  private static final String UPDATE_URL = BASE_URL + "/update.json?sharecode=" + SHARECODE + "&t=";
  private static final int INK = Color.parseColor("#12141a");
  private static final int PAPER = Color.parseColor("#f3efe6");
  private static final int MUTED = Color.parseColor("#a39c90");
  private static final int AMBER = Color.parseColor("#e4a04a");
  private static final int AMBER_INK = Color.parseColor("#2a1c08");

  private static final int REQUEST_FILE_CHOOSER = 1001;

  private WebView webView;
  private View errorView;
  private boolean updateRunning = false;
  private boolean pendingInstallAfterPermission = false;
  private boolean installerLaunched = false;
  private ValueCallback<Uri[]> filePathCallback;

  private String homeUrl() {
    return HOME_URL + "&_=" + System.currentTimeMillis();
  }

  /** 暴露给网页的 JS 接口：window.JiqunNative */
  private class NativeBridge {
    @JavascriptInterface
    public int getVersionCode() {
      return currentVersionCode();
    }

    @JavascriptInterface
    public String getVersionName() {
      return currentVersionName();
    }

    @JavascriptInterface
    public void openInBrowser(final String url) {
      runOnUiThread(
          new Runnable() {
            @Override
            public void run() {
              try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
              } catch (Exception ignored) {
                // 没有浏览器可用时忽略
              }
            }
          });
    }

    @JavascriptInterface
    public void startUpdate() {
      runOnUiThread(
          new Runnable() {
            @Override
            public void run() {
              beginUpdate();
            }
          });
    }

    @JavascriptInterface
    public void checkUpdate() {
      new Thread(
              new Runnable() {
                @Override
                public void run() {
                  try {
                    JSONObject info = fetchUpdateJson();
                    boolean newer = info.optInt("versionCode", 0) > currentVersionCode();
                    notifyUpdateCheck(info.toString(), newer, null);
                  } catch (Exception e) {
                    notifyUpdateCheck(
                        null, false, e.getMessage() == null ? "check failed" : e.getMessage());
                  }
                }
              })
          .start();
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    try {
      initUi(savedInstanceState);
    } catch (Throwable t) {
      showFatal(t);
    }
  }

  /** 启动失败时把错误直接画在屏幕上，避免"点开就闪退"无从排查。 */
  private void showFatal(Throwable t) {
    try {
      java.io.StringWriter sw = new java.io.StringWriter();
      t.printStackTrace(new java.io.PrintWriter(sw));
      String trace = sw.toString();
      if (trace.length() > 1200) trace = trace.substring(0, 1200);
      LinearLayout box = new LinearLayout(this);
      box.setOrientation(LinearLayout.VERTICAL);
      box.setBackgroundColor(INK);
      box.setPadding(48, 96, 48, 48);
      TextView title = new TextView(this);
      title.setText("启动出错了");
      title.setTextColor(PAPER);
      title.setTextSize(22);
      title.setTypeface(Typeface.DEFAULT_BOLD);
      box.addView(title);
      TextView detail = new TextView(this);
      detail.setText(trace);
      detail.setTextColor(MUTED);
      detail.setTextSize(12);
      box.addView(detail);
      setContentView(box);
    } catch (Throwable ignored) {
      // 极端情况下保持系统默认行为
    }
  }

  private void initUi(Bundle savedInstanceState) {
    Window window = getWindow();
    window.setStatusBarColor(INK);
    window.setNavigationBarColor(INK);

    FrameLayout root = new FrameLayout(this);
    root.setBackgroundColor(INK);

    CookieManager.getInstance().setAcceptCookie(true);

    webView = new WebView(this);
    webView.setBackgroundColor(INK);
    WebSettings settings = webView.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setDatabaseEnabled(true);
    settings.setLoadWithOverviewMode(true);
    settings.setUseWideViewPort(true);
    settings.setSupportZoom(false);
    settings.setAllowFileAccess(false);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setUserAgentString(settings.getUserAgentString() + " JiqunApp/1.3.4");
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
      settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    }
    webView.addJavascriptInterface(new NativeBridge(), "JiqunNative");

    webView.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return openExternallyIfNeeded(request.getUrl());
          }

          @Override
          public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            if (errorView != null) errorView.setVisibility(View.GONE);
            webView.setVisibility(View.VISIBLE);
          }

          @Override
          public void onReceivedError(
              WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) showError();
          }
        });
    webView.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public boolean onShowFileChooser(
              WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (filePathCallback != null) {
              filePathCallback.onReceiveValue(null);
            }
            filePathCallback = callback;
            Intent intent = null;
            try {
              intent = params.createIntent();
            } catch (Exception ignored) {
              // 回退到通用相册选择
            }
            if (intent == null) {
              intent = new Intent(Intent.ACTION_GET_CONTENT);
              intent.setType("image/*");
            }
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            if (intent.getType() == null || intent.getType().isEmpty()) intent.setType("image/*");
            try {
              startActivityForResult(Intent.createChooser(intent, "选择图片"), REQUEST_FILE_CHOOSER);
            } catch (Exception e) {
              filePathCallback = null;
              return false;
            }
            return true;
          }
        });
    root.addView(
        webView,
        new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

    errorView = buildErrorView();
    errorView.setVisibility(View.GONE);
    root.addView(
        errorView,
        new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

    setContentView(root);
    if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
      webView.loadUrl(homeUrl());
    }
  }

  private boolean openExternallyIfNeeded(Uri uri) {
    if (uri == null) return false;
    String scheme = uri.getScheme();
    String host = uri.getHost();
    String path = uri.getPath();
    if (path != null && path.toLowerCase().endsWith(".apk")) {
      try {
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(intent);
      } catch (Exception ignored) {
        // 忽略
      }
      return true;
    }
    if (("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme))
        && HOME_HOST.equalsIgnoreCase(host)) {
      return false;
    }
    try {
      startActivity(new Intent(Intent.ACTION_VIEW, uri));
    } catch (Exception ignored) {
      // 没有可处理的外部应用时忽略
    }
    return true;
  }

  private View buildErrorView() {
    LinearLayout box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER);
    box.setBackgroundColor(INK);
    box.setPadding(64, 64, 64, 64);

    TextView title = new TextView(this);
    title.setText("网络没连上");
    title.setTextColor(PAPER);
    title.setTextSize(26);
    title.setTypeface(Typeface.DEFAULT_BOLD);
    title.setGravity(Gravity.CENTER);
    box.addView(title);

    TextView hint = new TextView(this);
    hint.setText("检查一下网络，再点下面重新加载。");
    hint.setTextColor(MUTED);
    hint.setTextSize(15);
    hint.setGravity(Gravity.CENTER);
    LinearLayout.LayoutParams hintLp =
        new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    hintLp.topMargin = 24;
    box.addView(hint, hintLp);

    Button retry = new Button(this);
    retry.setText("重新加载");
    retry.setAllCaps(false);
    retry.setTextColor(AMBER_INK);
    retry.setBackgroundColor(AMBER);
    retry.setTextSize(16);
    retry.setOnClickListener(
        new View.OnClickListener() {
          @Override
          public void onClick(View v) {
            errorView.setVisibility(View.GONE);
            webView.setVisibility(View.VISIBLE);
            webView.loadUrl(homeUrl());
          }
        });
    LinearLayout.LayoutParams retryLp =
        new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    retryLp.topMargin = 40;
    box.addView(retry, retryLp);
    return box;
  }

  private void showError() {
    if (errorView != null) {
      webView.setVisibility(View.GONE);
      errorView.setVisibility(View.VISIBLE);
    }
  }

  // ==================== 版本检测与更新 ====================

  private int currentVersionCode() {
    try {
      PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) return (int) info.getLongVersionCode();
      @SuppressWarnings("deprecation")
      int legacy = info.versionCode;
      return legacy;
    } catch (Exception e) {
      return 0;
    }
  }

  private String currentVersionName() {
    try {
      PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
      return info.versionName == null ? "1.0.0" : info.versionName;
    } catch (Exception e) {
      return "1.0.0";
    }
  }

  private JSONObject fetchUpdateJson() throws Exception {
    HttpURLConnection conn =
        (HttpURLConnection) new URL(UPDATE_URL + System.currentTimeMillis()).openConnection();
    conn.setConnectTimeout(10000);
    conn.setReadTimeout(10000);
    conn.setInstanceFollowRedirects(true);
    String cookie = CookieManager.getInstance().getCookie(BASE_URL);
    if (cookie != null && !cookie.isEmpty()) conn.setRequestProperty("Cookie", cookie);
    try {
      int status = conn.getResponseCode();
      if (status != 200) throw new IOException("HTTP " + status);
      BufferedReader reader =
          new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
      StringBuilder sb = new StringBuilder();
      String line;
      while ((line = reader.readLine()) != null) sb.append(line);
      reader.close();
      return new JSONObject(sb.toString());
    } finally {
      conn.disconnect();
    }
  }

  private String appendShareCode(String url) {
    if (url.contains("sharecode=")) return url;
    return url + (url.contains("?") ? "&" : "?") + "sharecode=" + SHARECODE;
  }

  private void notifyWeb(final String state, final String value) {
    runOnUiThread(
        new Runnable() {
          @Override
          public void run() {
            if (webView == null) return;
            String js =
                "window.__jiqunUpdateStatus && window.__jiqunUpdateStatus("
                    + JSONObject.quote(state)
                    + ","
                    + JSONObject.quote(value)
                    + ")";
            webView.evaluateJavascript(js, null);
          }
        });
  }

  private void notifyUpdateCheck(final String json, final boolean newer, final String error) {
    runOnUiThread(
        new Runnable() {
          @Override
          public void run() {
            if (webView == null) return;
            String js =
                "window.__jiqunUpdateCheck && window.__jiqunUpdateCheck("
                    + (json == null ? "null" : JSONObject.quote(json))
                    + ","
                    + newer
                    + ","
                    + JSONObject.quote(error == null ? "" : error)
                    + ")";
            webView.evaluateJavascript(js, null);
          }
        });
  }

  private void toast(final String text, final int length) {
    runOnUiThread(
        new Runnable() {
          @Override
          public void run() {
            Toast.makeText(MainActivity.this, text, length).show();
          }
        });
  }

  private void beginUpdate() {
    if (updateRunning) return;
    updateRunning = true;
    notifyWeb("checking", "");
    new Thread(
            new Runnable() {
              @Override
              public void run() {
                try {
                  JSONObject info = fetchUpdateJson();
                  int newCode = info.optInt("versionCode", 0);
                  if (newCode <= currentVersionCode()) {
                    notifyWeb("latest", currentVersionName());
                    updateRunning = false;
                    return;
                  }
                  String rel = info.optString("url", "");
                  if (rel.isEmpty()) throw new IOException("no download url");
                  String apkUrl =
                      rel.startsWith("http")
                          ? rel
                          : BASE_URL + (rel.startsWith("/") ? rel : "/" + rel);
                  apkUrl = appendShareCode(apkUrl);

                  if (!canInstallPackages()) {
                    pendingInstallAfterPermission = true;
                    notifyWeb("permission", "");
                    runOnUiThread(
                        new Runnable() {
                          @Override
                          public void run() {
                            Toast.makeText(
                                    MainActivity.this,
                                    "请开启「允许安装未知应用」，返回后会自动继续",
                                    Toast.LENGTH_LONG)
                                .show();
                          }
                        });
                    openInstallSettings();
                    updateRunning = false;
                    return;
                  }

                  File apk = downloadApk(apkUrl);
                  if (!canInstallPackages()) {
                    pendingInstallAfterPermission = true;
                    notifyWeb("permission", "");
                    openInstallSettings();
                    updateRunning = false;
                    return;
                  }
                  launchInstaller(apk);
                } catch (Exception e) {
                  final String message = e.getMessage() == null ? "更新失败" : e.getMessage();
                  toast("更新失败：" + message, Toast.LENGTH_LONG);
                  notifyWeb("error", message);
                } finally {
                  updateRunning = false;
                }
              }
            })
        .start();
  }

  private boolean canInstallPackages() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
    return getPackageManager().canRequestPackageInstalls();
  }

  private void openInstallSettings() {
    runOnUiThread(
        new Runnable() {
          @Override
          public void run() {
            try {
              startActivity(
                  new Intent(
                      Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                      Uri.parse("package:" + getPackageName())));
            } catch (Exception ignored) {
              // 忽略
            }
          }
        });
  }

  private File apkFile() {
    return new File(getCacheDir(), UpdateFileProvider.APK_NAME);
  }

  /** 把更新包下载到应用缓存，并校验确实是本应用的合法 APK。 */
  private File downloadApk(String apkUrl) throws Exception {
    notifyWeb("downloading", "0");
    File target = apkFile();
    File tmp = new File(getCacheDir(), UpdateFileProvider.APK_NAME + ".part");
    if (tmp.exists()) tmp.delete();
    if (target.exists()) target.delete();
    HttpURLConnection conn = (HttpURLConnection) new URL(apkUrl).openConnection();
    conn.setConnectTimeout(15000);
    conn.setReadTimeout(30000);
    conn.setInstanceFollowRedirects(true);
    String cookie = CookieManager.getInstance().getCookie(BASE_URL);
    if (cookie != null && !cookie.isEmpty()) conn.setRequestProperty("Cookie", cookie);
    OutputStream out = null;
    InputStream in = null;
    try {
      conn.connect();
      int status = conn.getResponseCode();
      if (status != 200) throw new IOException("HTTP " + status);
      long total = conn.getContentLengthLong();
      in = conn.getInputStream();
      out = new FileOutputStream(tmp);
      byte[] buf = new byte[16384];
      long done = 0;
      int lastPct = -1;
      boolean headerChecked = false;
      int read;
      while ((read = in.read(buf)) > 0) {
        if (!headerChecked) {
          headerChecked = true;
          if (read < 2 || buf[0] != 'P' || buf[1] != 'K') {
            throw new IOException("下载内容不是安装包");
          }
        }
        out.write(buf, 0, read);
        done += read;
        if (total > 0) {
          int pct = (int) (done * 100 / total);
          if (pct != lastPct) {
            lastPct = pct;
            notifyWeb("downloading", String.valueOf(pct));
          }
        }
      }
      out.flush();
      out.close();
      out = null;
      in.close();
      in = null;
      if (total > 0 && done != total) throw new IOException("下载不完整");
      if (done < 20000) throw new IOException("安装包异常");
      PackageInfo archive =
          getPackageManager().getPackageArchiveInfo(tmp.getAbsolutePath(), 0);
      if (archive == null || !getPackageName().equals(archive.packageName)) {
        throw new IOException("安装包校验失败");
      }
      if (!tmp.renameTo(target)) throw new IOException("无法保存安装包");
      return target;
    } finally {
      conn.disconnect();
      if (out != null) {
        try {
          out.close();
        } catch (Exception ignored) {
          // 忽略
        }
      }
      if (in != null) {
        try {
          in.close();
        } catch (Exception ignored) {
          // 忽略
        }
      }
      if (tmp.exists()) tmp.delete();
    }
  }

  /** 用系统安装器打开下载好的 APK（与浏览器下载安装同一路径，兼容性最好）。 */
  private void launchInstaller(File apk) throws Exception {
    Uri uri =
        Uri.parse("content://" + UpdateFileProvider.AUTHORITY + "/" + UpdateFileProvider.APK_NAME);
    Intent intent = new Intent(Intent.ACTION_VIEW);
    intent.setDataAndType(uri, "application/vnd.android.package-archive");
    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
    try {
      startActivity(intent);
    } catch (Exception first) {
      Intent fallback = new Intent(Intent.ACTION_INSTALL_PACKAGE);
      fallback.setDataAndType(uri, "application/vnd.android.package-archive");
      fallback.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
      fallback.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
      startActivity(fallback);
    }
    installerLaunched = true;
    notifyWeb("installing", "");
    toast("下载完成，请在系统弹窗里点「安装」", Toast.LENGTH_SHORT);
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (pendingInstallAfterPermission) {
      pendingInstallAfterPermission = false;
      boolean granted = canInstallPackages();
      if (granted) {
        final File apk = apkFile();
        if (apk.exists() && apk.length() > 20000) {
          new Thread(
                  new Runnable() {
                    @Override
                    public void run() {
                      try {
                        launchInstaller(apkFile());
                      } catch (Exception e) {
                        notifyWeb("error", e.getMessage() == null ? "调起安装失败" : e.getMessage());
                      }
                    }
                  })
              .start();
          return;
        }
        if (webView != null) {
          webView.postDelayed(
              new Runnable() {
                @Override
                public void run() {
                  beginUpdate();
                }
              },
              400);
        }
      } else {
        notifyWeb("permission", "");
      }
      return;
    }
    if (installerLaunched) {
      installerLaunched = false;
      notifyWeb("cancelled", "");
    }
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (requestCode != REQUEST_FILE_CHOOSER) return;
    if (filePathCallback == null) return;
    Uri[] results = null;
    if (resultCode == RESULT_OK && data != null) {
      if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
        int count = data.getClipData().getItemCount();
        results = new Uri[count];
        for (int i = 0; i < count; i++) {
          results[i] = data.getClipData().getItemAt(i).getUri();
        }
      } else if (data.getData() != null) {
        results = new Uri[] {data.getData()};
      }
    }
    filePathCallback.onReceiveValue(results);
    filePathCallback = null;
  }

  @Override
  protected void onSaveInstanceState(Bundle outState) {
    super.onSaveInstanceState(outState);
    if (webView != null) webView.saveState(outState);
  }

  @Override
  public void onBackPressed() {
    if (webView != null && webView.canGoBack()) {
      webView.goBack();
    } else {
      super.onBackPressed();
    }
  }

  @Override
  protected void onDestroy() {
    if (webView != null) {
      webView.destroy();
      webView = null;
    }
    super.onDestroy();
  }
}
