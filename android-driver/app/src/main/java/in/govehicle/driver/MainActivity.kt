package `in`.govehicle.driver

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FirebaseFirestore

class MainActivity : AppCompatActivity() {
    private val auth by lazy { FirebaseAuth.getInstance() }
    private val db by lazy { FirebaseFirestore.getInstance() }
    private lateinit var status: TextView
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
        root.addView(heading); root.addView(status)
        root.addView(login); root.addView(start); root.addView(stop); root.addView(logout)
        setContentView(root)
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