package com.gestiontransporte.gestion_transporte

import android.os.SystemClock
import android.provider.Settings
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterFragmentActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.gestiontransporte/auth_clock")
            .setMethodCallHandler { call, result ->
                if (call.method != "sample") {
                    result.notImplemented()
                    return@setMethodCallHandler
                }
                val bootCount = Settings.Global.getInt(contentResolver, Settings.Global.BOOT_COUNT, -1)
                result.success(
                    if (bootCount < 0) null
                    else mapOf("boot" to bootCount.toLong(), "elapsedMs" to SystemClock.elapsedRealtime())
                )
            }
    }
}
