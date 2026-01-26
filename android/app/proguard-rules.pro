# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.kts.

# --- CRITICAL: Keep All Kotlin Metadata and Intrinsic Support ---
-keep class kotlin.Metadata { *; }
-keep class kotlin.reflect.** { *; }
-keep class kotlin.jvm.** { *; }
-keep class kotlin.internal.** { *; }

# --- Kotlin Serialization (Aggressive) ---
-keepattributes *Annotation*, InnerClasses, EnclosingMethod, Signature, RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations
-dontnote kotlinx.serialization.AnnotationsKt

-keep class kotlinx.serialization.** { *; }
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# --- Application Models & API (Aggressive) ---
# Keep all data classes and their members
-keep class com.podcastclient.data.remote.dto.** { *; }
-keepclassmembers class com.podcastclient.data.remote.dto.** { *; }

# Keep all API interfaces and their members
# CRITICAL: Do NOT allow obfuscation here, ensuring signatures are kept
-keep class com.podcastclient.data.remote.api.** { *; }
-keepclassmembers class com.podcastclient.data.remote.api.** { *; }
-keep interface com.podcastclient.data.remote.api.** { *; }

# Keep serializer companion objects
-keep,includedescriptorclasses class com.podcastclient.**$$serializer { *; }
-keepclassmembers class com.podcastclient.** {
    *** Companion;
}
-keepclasseswithmembers class com.podcastclient.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# --- Retrofit (Standard + Coroutines) ---
-dontwarn retrofit2.**
-keep class retrofit2.** { *; }
-keepattributes Signature, InnerClasses, EnclosingMethod
-keepattributes RuntimeVisibleAnnotations, RuntimeVisibleParameterAnnotations

# Original Retrofit rule was too permissive (allowobfuscation). 
# We explicitly keep definitions that use Retrofit annotations.
-keep interface * {
    @retrofit2.http.* <methods>;
}

-dontwarn org.codehaus.mojo.animal_sniffer.IgnoreJRERequirement

# --- OkHttp ---
-dontwarn okhttp3.**
-dontwarn okio.**

# --- Room ---
-keep class * extends androidx.room.RoomDatabase
-dontwarn androidx.room.paging.**
