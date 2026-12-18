package in.govehicle.customer;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import androidx.browser.customtabs.CustomTabsIntent;

public class MainActivity extends Activity {
    private static final Uri CUSTOMER_PORTAL =
        Uri.parse("https://nitanramteke1991-a11y.github.io/GoVehicle/customer.html");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        CustomTabsIntent tabs = new CustomTabsIntent.Builder()
            .setShowTitle(true)
            .setUrlBarHidingEnabled(false)
            .build();
        tabs.launchUrl(this, CUSTOMER_PORTAL);
        finish();
    }
}
