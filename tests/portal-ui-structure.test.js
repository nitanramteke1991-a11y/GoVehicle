const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const pages = {
  customer: {
    file: 'customer.html',
    hooks: ['googleLogin', 'book', 'pickup', 'drop', 'map', 'gps', 'myBookings', 'liveTrackingMap', 'bookingStatus'],
    nav: ['home', 'booking', 'reports', 'wallet', 'profile'],
    navAttribute: 'data-tab'
  },
  driver: {
    file: 'driver.html',
    hooks: ['googleLogin', 'setOnline', 'setOffline', 'driverLocationStatus'],
    nav: ['driverHome', 'driverBookings', 'driverVehicle', 'driverShareRide', 'driverEarningsPage', 'driverProfilePage'],
    navAttribute: 'data-page'
  },
  admin: {
    file: 'admin.html',
    hooks: ['googleLogin', 'refreshAdmin', 'allBookings', 'driverApplications', 'allDrivers', 'adminGoodsVehicles', 'fareRateEditor', 'adminReportsPage'],
    nav: ['adminOverview', 'adminBookings', 'adminDrivers', 'adminShareRide', 'adminPricingPage', 'adminReportsPage', 'adminSafetyPage'],
    navAttribute: 'data-page'
  }
};

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('all portals keep the shared modern app shell and legacy behavior hooks', () => {
  for (const [name, config] of Object.entries(pages)) {
    const html = read(config.file);
    assert.match(html, /name="viewport"/, name + ' viewport metadata');
    assert.match(html, /href="style\.css"/, name + ' shared stylesheet');
    assert.match(html, /class="[^"]*gv-app[^"]*"/, name + ' modern app shell');
    for (const id of config.hooks) assert.match(html, new RegExp('id="' + id + '"'), name + ' hook #' + id);
    for (const id of config.nav) {
      if (name === 'customer') assert.match(html, new RegExp(config.navAttribute + '="' + id + '"'), name + ' navigation item ' + id);
      else assert.match(html, new RegExp('id="' + id + '"'), name + ' navigation target #' + id);
    }
  }
});

test('shared UI supports keyboard focus, reduced motion and narrow mobile screens', () => {
  const css = read('style.css');
  assert.match(css, /:focus-visible/, 'visible keyboard focus');
  assert.match(css, /prefers-reduced-motion\s*:\s*reduce/, 'reduced motion preference');
  assert.match(css, /@media\s*\(max-width:\s*380px\)/, 'narrow phone layout');
  assert.match(css, /overflow-x:\s*hidden/, 'prevent page-level horizontal overflow');
  assert.match(css, /--gv-navy:/, 'shared design tokens');
});
