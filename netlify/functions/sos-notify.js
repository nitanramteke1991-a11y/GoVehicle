'use strict';

const { createNetlifyHandler } = require('../lib/adapter');
const handler = require('../../api/sos/notify');

exports.handler = createNetlifyHandler(handler);
