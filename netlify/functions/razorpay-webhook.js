'use strict';

const { createNetlifyHandler } = require('../lib/adapter');
const handler = require('../../api/webhooks/razorpay');

exports.handler = createNetlifyHandler(handler);
