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

# Capacitor plugins (including @capacitor-community/text-to-speech) need no rules
# here: :capacitor-android ships consumer rules that keep every class extending
# com.getcapacitor.Plugin, their annotations and @PluginMethod members.

# Keep line numbers so crash stack traces from a phone stay readable
# (decode class names with app/build/outputs/mapping/release/mapping.txt).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
