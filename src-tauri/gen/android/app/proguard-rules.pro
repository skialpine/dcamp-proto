# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

-keep class com.decentespresso.dcamp.prototype.MainActivity {
    public boolean startPush();
    private static native void nativeOnFcmRoute(java.lang.String);
    private static native void nativeOnFcmToken(java.lang.String, java.lang.String);
}

-keep class com.decentespresso.dcamp.prototype.DcampNotificationPollPlugin {
    public <init>(android.app.Activity);
    public void configurePoll(app.tauri.plugin.Invoke);
    public void pollStatus(app.tauri.plugin.Invoke);
    public void pollDelivered(app.tauri.plugin.Invoke);
    public void previousPollOptIn(app.tauri.plugin.Invoke);
}

-keep class com.decentespresso.dcamp.prototype.DcampSharePlugin {
    public <init>(android.app.Activity);
    public void shareLink(app.tauri.plugin.Invoke);
}

-keep class com.decentespresso.dcamp.prototype.DcampTextSizePlugin {
    public <init>(android.app.Activity);
    public void textSize(app.tauri.plugin.Invoke);
}
