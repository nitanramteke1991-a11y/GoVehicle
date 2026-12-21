'use strict';

const { createNetlifyHandler } = require('../lib/adapter');
const handler = require('../../api/payments/create-order');

exports.handler = createNetlifyHandler(handler);
