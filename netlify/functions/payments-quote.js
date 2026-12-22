'use strict';

const { createNetlifyHandler } = require('../lib/adapter');
const handler = require('../../api/payments/quote');

exports.handler = createNetlifyHandler(handler);
