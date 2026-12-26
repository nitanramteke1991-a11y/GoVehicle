package `in`.govehicle.driver

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore

class DriverLocationService : Service() {
    private val channelId = "govehicle_driver_tracking"
    private val db by lazy { FirebaseFirestore.getInstance() }
    private val fused by lazy { LocationServices.getFusedLocationProviderClient(this) }
    private var callback: LocationCallback? = null
    private var tripListener: com.google.firebase.firestore.ListenerRegistration? = null

    override fun onCreate() {
        super.onCreate()
        createChannel()
        val notification = notification("Trip सुरू झाल्यावर GPS अपडेट शेअर होतील.")
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(1001, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        } else startForeground(1001, notification)
        beginTripListener()
    }

    private fun beginTripListener() {
        val user = FirebaseAuth.getInstance().currentUser
        if (user == null) { stopSelf(); return }
        tripListener = db.collection("bookings").whereEqualTo("assignedDriverId", user.uid)
            .whereEqualTo("status", "started")
            .addSnapshotListener { snapshot, error ->
                if (error != null) {
                    updateNotification("Trip माहिती मिळाली नाही. GPS सेवा थांबवली.")
                    stopSelf()
                    return@addSnapshotListener
                }
                if (snapshot != null && !snapshot.isEmpty) startLocationUpdates()
                else {
                    stopLocationUpdates()
                    updateNotification("सध्या सुरू असलेली Trip नाही. GPS सेवा थांबवली.")
                    stopSelf()
                }
            }
    }

    private fun startLocationUpdates() {
        if (callback != null) return
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 5000L)
            .setMinUpdateDistanceMeters(10f).build()
        callback = object : LocationCallback() {
            override fun onLocationResult(result: LocationResult) {
                val location = result.lastLocation ?: return
                val user = FirebaseAuth.getInstance().currentUser ?: return
                db.collection("bookings").whereEqualTo("assignedDriverId", user.uid)
                    .whereEqualTo("status", "started").get()
                    .addOnSuccessListener { bookings ->
                        if (bookings.isEmpty) {
                            stopLocationUpdates()
                            updateNotification("Trip पूर्ण. GPS शेअरिंग थांबवले.")
                            stopSelf()
                        } else {
                            val payload = mapOf(
                                "lat" to location.latitude,
                                "lng" to location.longitude,
                                "accuracy" to location.accuracy.toInt()
                            )
                            val batch = db.batch()
                            bookings.documents.forEach { doc ->
                                batch.update(doc.reference, mapOf(
                                    "driverLocation" to payload,
                                    "driverLocationUpdatedAt" to FieldValue.serverTimestamp()
                                ))
                            }
                            batch.commit().addOnSuccessListener {
                                updateNotification("Live GPS सुरू · Accuracy ${location.accuracy.toInt()} m")
                            }
                        }
                    }
                    .addOnFailureListener { updateNotification("GPS अपडेट सेव्ह झाले नाही. नेटवर्क तपासा.") }
            }
        }
        try {
            fused.requestLocationUpdates(request, callback!!, mainLooper)
            updateNotification("Trip सुरू · Live GPS सुरू होत आहे.")
        } catch (_: SecurityException) {
            updateNotification("Location permission बंद आहे.")
            stopSelf()
        }
    }

    private fun stopLocationUpdates() {
        callback?.let { fused.removeLocationUpdates(it) }
        callback = null
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(channelId, "GoVehicle Trip Tracking", NotificationManager.IMPORTANCE_LOW)
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun notification(message: String): Notification =
        NotificationCompat.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("GoVehicle Driver")
            .setContentText(message).setOngoing(true).build()

    private fun updateNotification(message: String) {
        getSystemService(NotificationManager::class.java).notify(1001, notification(message))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY

    override fun onDestroy() {
        tripListener?.remove()
        stopLocationUpdates()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
