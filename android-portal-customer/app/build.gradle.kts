plugins { id("com.android.application") }
android {
    namespace = "in.govehicle.customer"
    compileSdk = 35
    defaultConfig {
        applicationId = "in.govehicle.customer"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }
}
dependencies {
    implementation("androidx.browser:browser:1.8.0")
}
