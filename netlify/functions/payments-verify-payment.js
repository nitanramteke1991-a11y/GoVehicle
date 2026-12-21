'use strict';

const { createNetlifyHandler } = require('./_shared/adapter');
const handler = require('../../api/payments/verify-payment');

exports.handler = createNetlifyHandler(handler);
