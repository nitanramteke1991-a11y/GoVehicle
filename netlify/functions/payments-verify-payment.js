'use strict';

const { createNetlifyHandler } = require('../lib/adapter');
const handler = require('../../api/payments/verify-payment');

exports.handler = createNetlifyHandler(handler);
