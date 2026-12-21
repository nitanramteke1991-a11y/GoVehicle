'use strict';

const { createNetlifyHandler } = require('./_shared/adapter');
const handler = require('../../api/webhooks/razorpay');

exports.handler = createNetlifyHandler(handler);
