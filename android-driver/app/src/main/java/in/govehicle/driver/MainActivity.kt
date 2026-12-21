package `in`.govehicle.driver

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.EditText
import android.widget.ScrollView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.location.LocationServices
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore

class MainActivity : AppCompatActivity() {
    private val auth by lazy { FirebaseAuth.getInstance() }
    private val db by lazy { FirebaseFirestore.getInstance() }
    private lateinit var status: TextView
    private lateinit var emergencyNameInput: EditText
    private lateinit var emergencyPhoneInput: EditText
    private val signInRequest = 4102
    private val permissionRequest = 4103

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        render()
        if (FirebaseApp.getApps(this).isEmpty()) status.text =
            "Firebase सेटअप बाकी आहे. android-driver/app/google-services.json जोडा."
        else updateStatus()
    }

    private fun render() {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 64, 40, 40)
            gravity = Gravity.CENTER_HORIZONTAL
        }
        val heading = TextView(this).apply {
            text = "GoVehicle Driver"
            textSize = 28f
            setTextColor(0xFF142B55.toInt())
        }
        status = TextView(this).apply {
            text = "Google खात्याने लॉगिन करा."
            textSize = 16f
            setPadding(0, 28, 0, 28)
        }
        val login = Button(this).apply { text = "Google द्वारे Login"; setOnClickListener { beginGoogleSignIn() } }
        val start = Button(this).apply { text = "Live GPS सुरू करा"; setOnClickListener { checkDriverAndStart() } }
        val stop = Button(this).apply {
            text = "GPS बंद करा"
            setOnClickListener {
                stopService(Intent(this@MainActivity, DriverLocationService::class.java))
                status.text = "GPS सेवा बंद केली."
            }
        }
        val logout = Button(this).apply {
            text = "Logout"
            setOnClickListener {
                stopService(Intent(this@MainActivity, DriverLocationService::class.java))
                auth.signOut()
                status.text = "Logout झाले."
            }
        }
        emergencyNameInput = EditText(this).apply {
            hint = "Emergency Contact नाव"
            singleLine = true
            textSize = 16f
        }
        emergencyPhoneInput = EditText(this).apply {
            hint = "Emergency Contact 10 अंकी मोबाईल"
            inputType = android.text.InputType.TYPE_CLASS_PHONE
            singleLine = true
            textSize = 16f
        }
        val saveContact = Button(this).apply {
            text = "Emergency Contact सेव्ह करा"
            setOnClickListener { saveEmergencyContact() }
        }
        val sos = Button(this).apply {
            text = "🆘 आपत्कालीन SOS पाठवा"
            setTextColor(0xFFFFFFFF.toInt())
            setBackgroundColor(0xFFB91C1C.toInt())
            setOnClickListener { confirmAndSendSos() }
        }
        val call112 = Button(this).apply {
            text = "📞 112 आपत्कालीन मदत"
            setOnClickListener {
                val intent = Intent(Intent.ACTION_DIAL, android.net.Uri.parse("tel:112"))
                startActivity(intent)
            }
        }
        root.addView(heading); root.addView(status)
        root.addView(login); root.addView(start); root.addView(stop)
        root.addView(TextView(this).apply { text = "आपत्कालीन संपर्क"; textSize = 20f; setPadding(0, 24, 0, 8) })
        root.addView(emergencyNameInput); root.addView(emergencyPhoneInput)
        root.addView(saveContact); root.addView(sos); root.addView(call112); root.addView(logout)
        val scroll = ScrollView(this).apply { addView(root) }
        setContentView(scroll)
    }

    private fun beginGoogleSignIn() {
        if (FirebaseApp.getApps(this).isEmpty()) {
            status.text = "Firebase Android App कॉन्फिगरेशन जोडणे आवश्यक आहे."
            return
        }
        status.text = "Google Login सुरू होत आहे..."
        val webClientId = getString(R.string.google_web_client_id)
        if (webClientId.startsWith("REPLACE_")) {
            status.text = "strings.xml मध्ये Firebase Web Client ID भरा."
            return
        }
        val options = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(webClientId).requestEmail().build()
        startActivityForResult(GoogleSignIn.getClient(this, options).signInIntent, signInRequest)
    }

    @Deprecated("Google Sign-In result callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != signInRequest) return

        if (resultCode != Activity.RESULT_OK || data == null) {
            val signInException = try {
                data?.let { GoogleSignIn.getSignedInAccountFromIntent(it).exception }
            } catch (_: Exception) {
                null
            }
            status.text = if (signInException is ApiException) {
                "Google Login अयशस्वी (कोड ${signInException.statusCode}): ${signInException.status.statusMessage ?: "तपशील उपलब्ध नाही"}. Firebase SHA-1/OAuth सेटिंग तपासा."
            } else {
                "Google Login पूर्ण झाले नाही (resultCode=$resultCode). Firebase मधील SHA-1/OAuth सेटिंग तपासणे आवश्यक आहे."
            }
            return
        }

        try {
            val account = GoogleSignIn.getSignedInAccountFromIntent(data).getResult(ApiException::class.java)
            val idToken = account.idToken
            if (idToken.isNullOrBlank()) {
                status.text = "Google ID Token मिळाला नाही. Firebase Web Client ID/OAuth तपासा."
                return
            }
            val credential = GoogleAuthProvider.getCredential(idToken, null)
            status.text = "Firebase मध्ये Login तपासत आहे..."
            auth.signInWithCredential(credential).addOnSuccessListener { updateStatus() }
                .addOnFailureListener { status.text = "Firebase Login अयशस्वी: ${it.localizedMessage ?: it.javaClass.simpleName}" }
        } catch (e: Exception) {
            val detail = if (e is ApiException) "कोड ${e.statusCode}: ${e.status.statusMessage}" else e.localizedMessage
            status.text = "Google Login अयशस्वी: ${detail ?: e.javaClass.simpleName}"
        }
    }

    private fun updateStatus() {
        val user = auth.currentUser
        status.text = if (user == null) "Google खात्याने लॉगिन करा." else "Login: ${user.email}"
        if (user != null) {
            db.collection("users").document(user.uid).get().addOnSuccessListener { profile ->
                emergencyNameInput.setText(profile.getString("emergencyContactName") ?: "")
                emergencyPhoneInput.setText(profile.getString("emergencyContactPhone") ?: "")
            }
        }
    }

    private fun saveEmergencyContact() {
        val user = auth.currentUser
        if (user == null) { status.text = "आधी Google Login करा."; return }
        val name = emergencyNameInput.text.toString().trim()
        val phone = emergencyPhoneInput.text.toString().trim()
        if (name.length < 2 || !phone.matches(Regex("^[0-9]{10}$"))) {
            status.text = "संपर्काचे नाव आणि योग्य 10 अंकी मोबाईल नंबर भरा."
            return
        }
        db.collection("users").document(user.uid).update(mapOf(
            "emergencyContactName" to name,
            "emergencyContactPhone" to phone,
            "updatedAt" to FieldValue.serverTimestamp()
        )).addOnSuccessListener {
            status.text = "Emergency Contact सेव्ह झाला."
        }.addOnFailureListener {
            status.text = "संपर्क सेव्ह झाला नाही: ${it.localizedMessage}"
        }
    }

    private fun confirmAndSendSos() {
        val user = auth.currentUser
        if (user == null) { status.text = "SOS साठी आधी Google Login करा."; return }
        val name = emergencyNameInput.text.toString().trim()
        val phone = emergencyPhoneInput.text.toString().trim()
        if (name.length < 2 || !phone.matches(Regex("^[0-9]{10}$"))) {
            status.text = "आधी Emergency Contact नाव व 10 अंकी नंबर सेव्ह करा."
            return
        }
        androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("आपत्कालीन SOS")
            .setMessage("तुमचा SOS अलर्ट GoVehicle Admin कडे पाठवला जाईल. लोकेशन उपलब्ध असल्यास जोडले जाईल. SMS/WhatsApp आपोआप जाणार नाही आणि 112 वर आपोआप कॉल होणार नाही. पुढे जायचे आहे?")
            .setNegativeButton("रद्द करा", null)
            .setPositiveButton("SOS पाठवा") { _, _ -> submitSos(user.uid, name, phone) }
            .show()
    }

    private fun submitSos(uid: String, contactName: String, contactPhone: String) {
        status.text = "SOS अलर्ट पाठवत आहे..."
        val send: (Map<String, Any>?) -> Unit = { location ->
            val user = auth.currentUser
            if (user == null || user.uid != uid) {
                status.text = "Login बदलले. कृपया पुन्हा Login करा."
            } else {
                db.collection("users").document(uid).get().addOnSuccessListener { profile ->
                    val alert = hashMapOf<String, Any?>(
                        "ownerUid" to uid,
                        "userRole" to "driver",
                        "accountName" to (user.displayName ?: profile.getString("name") ?: ""),
                        "accountEmail" to (user.email ?: ""),
                        "contactName" to contactName,
                        "contactPhone" to contactPhone,
                        "location" to location,
                        "status" to "open",
                        "createdAt" to FieldValue.serverTimestamp()
                    )
                    db.collection("sosAlerts").add(alert)
                        .addOnSuccessListener { status.text = "SOS अलर्ट Admin कडे नोंदवला. तातडीच्या मदतीसाठी 112 वर कॉल करा." }
                        .addOnFailureListener { status.text = "SOS पाठवता आला नाही: ${it.localizedMessage}. आवश्यक असल्यास 112 वर कॉल करा." }
                }.addOnFailureListener {
                    status.text = "प्रोफाइल तपासता आले नाही: ${it.localizedMessage}"
                }
            }
        }
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fine && !coarse) {
            send(null)
            return
        }
        try {
            LocationServices.getFusedLocationProviderClient(this).lastLocation
                .addOnSuccessListener { loc ->
                    val coords = if (loc == null) null else mapOf(
                        "lat" to loc.latitude,
                        "lng" to loc.longitude,
                        "accuracyMeters" to loc.accuracy.toInt()
                    )
                    send(coords)
                }
                .addOnFailureListener { send(null) }
        } catch (_: SecurityException) {
            send(null)
        }
    }

    private fun checkDriverAndStart() {
        val user = auth.currentUser
        if (user == null) { status.text = "आधी Google Login करा."; return }
        db.collection("users").document(user.uid).get()
            .addOnSuccessListener { profile ->
                if (profile.getString("role") != "driver" || profile.getBoolean("driverApproved") != true) {
                    status.text = "Admin मंजूर Driver खाते आवश्यक आहे."
                    return@addOnSuccessListener
                }
                requestLocationPermissions()
            }
            .addOnFailureListener { status.text = "Driver प्रोफाइल मिळाले नाही: ${it.localizedMessage}" }
    }

    private fun requestLocationPermissions() {
        val needed = mutableListOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (Build.VERSION.SDK_INT >= 33) needed.add(Manifest.permission.POST_NOTIFICATIONS)
        val missing = needed.filter { ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isNotEmpty()) ActivityCompat.requestPermissions(this, missing.toTypedArray(), permissionRequest)
        else startTrackingService()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == permissionRequest) {
            val fineGranted = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (fineGranted) startTrackingService()
            else status.text = "Precise Location परवानगी आवश्यक आहे."
        }
    }

    private fun startTrackingService() {
        ContextCompat.startForegroundService(this, Intent(this, DriverLocationService::class.java))
        status.text = "Live GPS सेवा सुरू केली. फक्त सुरू असलेल्या Trip साठी लोकेशन शेअर होईल."
    }
}