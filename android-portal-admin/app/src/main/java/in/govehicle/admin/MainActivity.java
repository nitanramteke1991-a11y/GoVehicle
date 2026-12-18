package in.govehicle.admin;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import androidx.browser.customtabs.CustomTabsIntent;

public class MainActivity extends Activity {
    private static final Uri ADMIN_PORTAL =
        Uri.parse("https://nitanramteke1991-a11y.github.io/GoVehicle/admin.html");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CustomTabsIntent tabs = new CustomTabsIntent.Builder()
            .setShowTitle(true)
            .setUrlBarHidingEnabled(false)
            .build();
        tabs.launchUrl(this, ADMIN_PORTAL);
        finish();
    }
}
