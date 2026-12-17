"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const scriptPath = path.join(__dirname, "..", "scripts", "set-test-admin.js");

test("admin bootstrap refuses the production Firebase project", () => {
  const result = spawnSync(process.execPath, [scriptPath], {
    encoding: "utf8",
    env: {
      ...process.env,
      GOOGLE_CLOUD_PROJECT: "govehicle-911c0",
      GCLOUD_PROJECT: ""
    }
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /restricted to the GoVehicle TEST project/);
  assert.doesNotMatch(result.stdout + result.stderr, /Admin claim successfully set/);
});

test("admin bootstrap refuses to run without an explicit test project", () => {
  const result = spawnSync(process.execPath, [scriptPath], {
    encoding: "utf8",
    env: {
      ...process.env,
      GOOGLE_CLOUD_PROJECT: "",
      GCLOUD_PROJECT: ""
    }
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /set GOOGLE_CLOUD_PROJECT=govehicle-test/);
});
