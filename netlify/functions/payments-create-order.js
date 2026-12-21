'use strict';

const { createNetlifyHandler } = require('./_shared/adapter');
const handler = require('../../api/payments/create-order');

exports.handler = createNetlifyHandler(handler);
